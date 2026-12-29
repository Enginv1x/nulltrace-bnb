// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ReentrancyGuard} from "./lib/ReentrancyGuard.sol";
import {SafeERC20, IERC20Minimal} from "./lib/SafeERC20.sol";

/// @title NullTraceVault
/// @notice BSC Testnet invoice escrow. token == address(0) means native tBNB.
contract NullTraceVault is ReentrancyGuard {
    using SafeERC20 for IERC20Minimal;

    enum InvoiceStatus {
        None,
        Open,
        Paid,
        Released,
        Cancelled
    }

    struct Invoice {
        uint256 id;
        address merchant;
        address payer;
        address token;
        uint256 amount;
        string memoHash;
        InvoiceStatus status;
        uint64 createdAt;
        uint64 settledAt;
    }

    struct VaultStats {
        uint256 invoiceCount;
        uint256 openCount;
        uint256 paidCount;
        uint256 releasedCount;
        uint256 cancelledCount;
        uint256 escrowedNative;
        uint256 releasedNative;
    }

    uint256 public invoiceCount;
    uint256 public openCount;
    uint256 public paidCount;
    uint256 public releasedCount;
    uint256 public cancelledCount;
    uint256 public escrowedNative;
    uint256 public releasedNative;

    mapping(uint256 => Invoice) private _invoices;
    mapping(address => uint256[]) private _userInvoices;
    mapping(address => mapping(address => uint256)) public escrowedTokens;
    mapping(address => mapping(address => uint256)) public releasedTokens;

    event InvoiceCreated(
        uint256 indexed invoiceId,
        address indexed merchant,
        address indexed payer,
        address token,
        uint256 amount,
        string memoHash
    );
    event InvoicePaid(uint256 indexed invoiceId, address indexed payer, address token, uint256 amount);
    event InvoiceReleased(uint256 indexed invoiceId, address indexed merchant, address token, uint256 amount);
    event InvoiceCancelled(uint256 indexed invoiceId, address indexed actor, InvoiceStatus previousStatus);

    error ZeroAddress();
    error ZeroAmount();
    error InvoiceNotFound(uint256 invoiceId);
    error NotMerchant(uint256 invoiceId);
    error NotPayer(uint256 invoiceId);
    error NotParty(uint256 invoiceId);
    error InvalidStatus(uint256 invoiceId, InvoiceStatus expected, InvoiceStatus actual);
    error WrongNativeAmount(uint256 expected, uint256 actual);
    error UnexpectedNativeValue();
    error NativeTransferFailed();
    error MemoTooLong();

    uint256 public constant MAX_MEMO_BYTES = 256;

    function createInvoice(address payer, address token, uint256 amount, string calldata memoHash)
        external
        returns (uint256 invoiceId)
    {
        if (payer == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (bytes(memoHash).length > MAX_MEMO_BYTES) revert MemoTooLong();

        invoiceId = ++invoiceCount;
        _invoices[invoiceId] = Invoice({
            id: invoiceId,
            merchant: msg.sender,
            payer: payer,
            token: token,
            amount: amount,
            memoHash: memoHash,
            status: InvoiceStatus.Open,
            createdAt: uint64(block.timestamp),
            settledAt: 0
        });

        _userInvoices[msg.sender].push(invoiceId);
        if (payer != msg.sender) {
            _userInvoices[payer].push(invoiceId);
        }
        unchecked {
            ++openCount;
        }

        emit InvoiceCreated(invoiceId, msg.sender, payer, token, amount, memoHash);
    }

    function payInvoice(uint256 invoiceId) external payable nonReentrant {
        Invoice storage inv = _requireInvoice(invoiceId);
        if (inv.status != InvoiceStatus.Open) {
            revert InvalidStatus(invoiceId, InvoiceStatus.Open, inv.status);
        }
        if (msg.sender != inv.payer) revert NotPayer(invoiceId);

        inv.status = InvoiceStatus.Paid;
        inv.settledAt = uint64(block.timestamp);
        unchecked {
            --openCount;
            ++paidCount;
        }

        if (inv.token == address(0)) {
            if (msg.value != inv.amount) revert WrongNativeAmount(inv.amount, msg.value);
            escrowedNative += inv.amount;
        } else {
            if (msg.value != 0) revert UnexpectedNativeValue();
            IERC20Minimal(inv.token).safeTransferFrom(msg.sender, address(this), inv.amount);
            escrowedTokens[inv.token][address(this)] += inv.amount;
        }

        emit InvoicePaid(invoiceId, msg.sender, inv.token, inv.amount);
    }

    function releaseInvoice(uint256 invoiceId) external nonReentrant {
        Invoice storage inv = _requireInvoice(invoiceId);
        if (msg.sender != inv.merchant) revert NotMerchant(invoiceId);
        if (inv.status != InvoiceStatus.Paid) {
            revert InvalidStatus(invoiceId, InvoiceStatus.Paid, inv.status);
        }

        inv.status = InvoiceStatus.Released;
        inv.settledAt = uint64(block.timestamp);
        unchecked {
            --paidCount;
            ++releasedCount;
        }

        _payout(inv.token, inv.merchant, inv.amount);
        emit InvoiceReleased(invoiceId, msg.sender, inv.token, inv.amount);
    }

    function cancelInvoice(uint256 invoiceId) external nonReentrant {
        Invoice storage inv = _requireInvoice(invoiceId);
        if (msg.sender != inv.merchant && msg.sender != inv.payer) revert NotParty(invoiceId);

        InvoiceStatus previous = inv.status;
        if (previous != InvoiceStatus.Open && previous != InvoiceStatus.Paid) {
            revert InvalidStatus(invoiceId, InvoiceStatus.Open, previous);
        }

        inv.status = InvoiceStatus.Cancelled;
        inv.settledAt = uint64(block.timestamp);
        unchecked {
            ++cancelledCount;
        }

        if (previous == InvoiceStatus.Open) {
            unchecked {
                --openCount;
            }
        } else {
            unchecked {
                --paidCount;
            }
            _payout(inv.token, inv.payer, inv.amount);
        }

        emit InvoiceCancelled(invoiceId, msg.sender, previous);
    }

    function getInvoice(uint256 invoiceId) external view returns (Invoice memory) {
        Invoice memory inv = _invoices[invoiceId];
        if (inv.status == InvoiceStatus.None) revert InvoiceNotFound(invoiceId);
        return inv;
    }

    function getUserInvoices(address user) external view returns (uint256[] memory) {
        return _userInvoices[user];
    }

    function vaultStats() external view returns (VaultStats memory) {
        return VaultStats({
            invoiceCount: invoiceCount,
            openCount: openCount,
            paidCount: paidCount,
            releasedCount: releasedCount,
            cancelledCount: cancelledCount,
            escrowedNative: escrowedNative,
            releasedNative: releasedNative
        });
    }

    function _requireInvoice(uint256 invoiceId) private view returns (Invoice storage inv) {
        inv = _invoices[invoiceId];
        if (inv.status == InvoiceStatus.None) revert InvoiceNotFound(invoiceId);
    }

    function _payout(address token, address to, uint256 amount) private {
        if (token == address(0)) {
            escrowedNative -= amount;
            releasedNative += amount;
            (bool ok,) = to.call{value: amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            escrowedTokens[token][address(this)] -= amount;
            releasedTokens[token][to] += amount;
            IERC20Minimal(token).safeTransfer(to, amount);
        }
    }

    receive() external payable {
        revert UnexpectedNativeValue();
    }
}
