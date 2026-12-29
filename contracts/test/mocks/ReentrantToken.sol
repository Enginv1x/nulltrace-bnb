// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {NullTraceVault} from "../../src/NullTraceVault.sol";

contract ReentrantToken {
    string public constant name = "Reentrant Token";
    string public constant symbol = "RENT";
    uint8 public constant decimals = 18;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    NullTraceVault public vault;
    uint256 public invoiceId;
    bool public attackOnTransferFrom;
    bool public attackOnTransfer;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function setAttack(address vault_, uint256 invoiceId_, bool onTransferFrom, bool onTransfer) external {
        vault = NullTraceVault(payable(vault_));
        invoiceId = invoiceId_;
        attackOnTransferFrom = onTransferFrom;
        attackOnTransfer = onTransfer;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _move(msg.sender, to, amount);
        if (attackOnTransfer) {
            vault.releaseInvoice(invoiceId);
        }
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed < amount) return false;
        allowance[from][msg.sender] = allowed - amount;
        _move(from, to, amount);
        if (attackOnTransferFrom) {
            vault.payInvoice(invoiceId);
        }
        return true;
    }

    function _move(address from, address to, uint256 amount) private {
        require(balanceOf[from] >= amount, "bal");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }
}
