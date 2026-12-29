// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockUSDT} from "../src/MockUSDT.sol";
import {NullTraceVault} from "../src/NullTraceVault.sol";
import {ReentrantToken} from "./mocks/ReentrantToken.sol";
import {RejectEther} from "./mocks/RejectEther.sol";

contract NullTraceVaultTest is Test {
    MockUSDT internal token;
    NullTraceVault internal vault;

    address internal merchant = address(0xBEEF);
    address internal payer = address(0xCAFE);
    address internal stranger = address(0xD00D);

    uint256 internal constant AMOUNT = 125 * 10 ** 6;
    uint256 internal constant NATIVE_AMOUNT = 0.25 ether;

    function setUp() public {
        token = new MockUSDT();
        vault = new NullTraceVault();

        vm.prank(payer);
        token.faucet();

        vm.deal(payer, 10 ether);
        vm.deal(merchant, 1 ether);
    }

    function _openErc20() internal returns (uint256 id) {
        vm.prank(merchant);
        id = vault.createInvoice(payer, address(token), AMOUNT, "ipfs://isp-bandwidth");
        vm.prank(payer);
        token.approve(address(vault), AMOUNT);
    }

    function _openNative() internal returns (uint256 id) {
        vm.prank(merchant);
        id = vault.createInvoice(payer, address(0), NATIVE_AMOUNT, "audit-milestone");
    }

    function test_CreateInvoiceHappyPath() public {
        vm.prank(merchant);
        uint256 id = vault.createInvoice(payer, address(token), AMOUNT, "memo-1");
        assertEq(id, 1);

        NullTraceVault.Invoice memory inv = vault.getInvoice(id);
        assertEq(inv.merchant, merchant);
        assertEq(inv.payer, payer);
        assertEq(inv.token, address(token));
        assertEq(inv.amount, AMOUNT);
        assertEq(inv.memoHash, "memo-1");
        assertEq(uint256(inv.status), uint256(NullTraceVault.InvoiceStatus.Open));

        NullTraceVault.VaultStats memory stats = vault.vaultStats();
        assertEq(stats.invoiceCount, 1);
        assertEq(stats.openCount, 1);
    }

    function test_CreateInvoiceZeroAmountReverts() public {
        vm.prank(merchant);
        vm.expectRevert(NullTraceVault.ZeroAmount.selector);
        vault.createInvoice(payer, address(token), 0, "x");
    }

    function test_CreateInvoiceZeroPayerReverts() public {
        vm.prank(merchant);
        vm.expectRevert(NullTraceVault.ZeroAddress.selector);
        vault.createInvoice(address(0), address(token), AMOUNT, "x");
    }

    function test_CreateInvoiceMemoTooLongReverts() public {
        bytes memory longMemo = new bytes(257);
        vm.prank(merchant);
        vm.expectRevert(NullTraceVault.MemoTooLong.selector);
        vault.createInvoice(payer, address(token), AMOUNT, string(longMemo));
    }

    function test_PayErc20InvoiceHappyPath() public {
        uint256 id = _openErc20();
        vm.prank(payer);
        vault.payInvoice(id);

        NullTraceVault.Invoice memory inv = vault.getInvoice(id);
        assertEq(uint256(inv.status), uint256(NullTraceVault.InvoiceStatus.Paid));
        assertEq(token.balanceOf(address(vault)), AMOUNT);
        assertEq(token.balanceOf(payer), token.DRIP_AMOUNT() - AMOUNT);

        NullTraceVault.VaultStats memory stats = vault.vaultStats();
        assertEq(stats.openCount, 0);
        assertEq(stats.paidCount, 1);
    }

    function test_PayNativeInvoiceHappyPath() public {
        uint256 id = _openNative();
        vm.prank(payer);
        vault.payInvoice{value: NATIVE_AMOUNT}(id);

        assertEq(address(vault).balance, NATIVE_AMOUNT);
        assertEq(vault.escrowedNative(), NATIVE_AMOUNT);
        assertEq(uint256(vault.getInvoice(id).status), uint256(NullTraceVault.InvoiceStatus.Paid));
    }

    function test_PayInvoiceWrongCallerReverts() public {
        uint256 id = _openErc20();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(NullTraceVault.NotPayer.selector, id));
        vault.payInvoice(id);
    }

    function test_DoublePayReverts() public {
        uint256 id = _openErc20();
        vm.prank(payer);
        vault.payInvoice(id);

        vm.prank(payer);
        token.approve(address(vault), AMOUNT);
        vm.prank(payer);
        vm.expectRevert(
            abi.encodeWithSelector(
                NullTraceVault.InvalidStatus.selector,
                id,
                NullTraceVault.InvoiceStatus.Open,
                NullTraceVault.InvoiceStatus.Paid
            )
        );
        vault.payInvoice(id);
    }

    function test_PayWithoutApprovalReverts() public {
        vm.prank(merchant);
        uint256 id = vault.createInvoice(payer, address(token), AMOUNT, "no-approve");
        vm.prank(payer);
        vm.expectRevert();
        vault.payInvoice(id);
    }

    function test_PayNativeWrongValueReverts() public {
        uint256 id = _openNative();
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(NullTraceVault.WrongNativeAmount.selector, NATIVE_AMOUNT, 1));
        vault.payInvoice{value: 1}(id);
    }

    function test_PayErc20WithNativeValueReverts() public {
        uint256 id = _openErc20();
        vm.prank(payer);
        vm.expectRevert(NullTraceVault.UnexpectedNativeValue.selector);
        vault.payInvoice{value: 1}(id);
    }

    function test_ReleaseInvoiceHappyPath() public {
        uint256 id = _openErc20();
        vm.prank(payer);
        vault.payInvoice(id);

        uint256 merchantBefore = token.balanceOf(merchant);
        vm.prank(merchant);
        vault.releaseInvoice(id);

        assertEq(token.balanceOf(merchant), merchantBefore + AMOUNT);
        assertEq(token.balanceOf(address(vault)), 0);
        assertEq(uint256(vault.getInvoice(id).status), uint256(NullTraceVault.InvoiceStatus.Released));
        assertEq(vault.vaultStats().releasedCount, 1);
    }

    function test_ReleaseNativeInvoice() public {
        uint256 id = _openNative();
        vm.prank(payer);
        vault.payInvoice{value: NATIVE_AMOUNT}(id);

        uint256 beforeBal = merchant.balance;
        vm.prank(merchant);
        vault.releaseInvoice(id);
        assertEq(merchant.balance, beforeBal + NATIVE_AMOUNT);
        assertEq(vault.releasedNative(), NATIVE_AMOUNT);
        assertEq(vault.escrowedNative(), 0);
    }

    function test_ReleaseByNonMerchantReverts() public {
        uint256 id = _openErc20();
        vm.prank(payer);
        vault.payInvoice(id);

        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(NullTraceVault.NotMerchant.selector, id));
        vault.releaseInvoice(id);
    }

    function test_ReleaseUnpaidReverts() public {
        uint256 id = _openErc20();
        vm.prank(merchant);
        vm.expectRevert(
            abi.encodeWithSelector(
                NullTraceVault.InvalidStatus.selector,
                id,
                NullTraceVault.InvoiceStatus.Paid,
                NullTraceVault.InvoiceStatus.Open
            )
        );
        vault.releaseInvoice(id);
    }

    function test_CancelOpenInvoiceByMerchant() public {
        uint256 id = _openErc20();
        vm.prank(merchant);
        vault.cancelInvoice(id);
        assertEq(uint256(vault.getInvoice(id).status), uint256(NullTraceVault.InvoiceStatus.Cancelled));
        assertEq(vault.vaultStats().cancelledCount, 1);
        assertEq(vault.vaultStats().openCount, 0);
    }

    function test_CancelOpenInvoiceByPayer() public {
        uint256 id = _openErc20();
        vm.prank(payer);
        vault.cancelInvoice(id);
        assertEq(uint256(vault.getInvoice(id).status), uint256(NullTraceVault.InvoiceStatus.Cancelled));
    }

    function test_CancelPaidInvoiceRefundsPayer() public {
        uint256 id = _openErc20();
        vm.prank(payer);
        vault.payInvoice(id);

        uint256 payerBefore = token.balanceOf(payer);
        vm.prank(merchant);
        vault.cancelInvoice(id);

        assertEq(token.balanceOf(payer), payerBefore + AMOUNT);
        assertEq(token.balanceOf(address(vault)), 0);
        assertEq(uint256(vault.getInvoice(id).status), uint256(NullTraceVault.InvoiceStatus.Cancelled));
    }

    function test_CancelPaidNativeRefundsPayer() public {
        uint256 id = _openNative();
        vm.prank(payer);
        vault.payInvoice{value: NATIVE_AMOUNT}(id);

        uint256 beforeBal = payer.balance;
        vm.prank(payer);
        vault.cancelInvoice(id);
        assertEq(payer.balance, beforeBal + NATIVE_AMOUNT);
    }

    function test_CancelByStrangerReverts() public {
        uint256 id = _openErc20();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(NullTraceVault.NotParty.selector, id));
        vault.cancelInvoice(id);
    }

    function test_CancelReleasedReverts() public {
        uint256 id = _openErc20();
        vm.prank(payer);
        vault.payInvoice(id);
        vm.prank(merchant);
        vault.releaseInvoice(id);

        vm.prank(merchant);
        vm.expectRevert(
            abi.encodeWithSelector(
                NullTraceVault.InvalidStatus.selector,
                id,
                NullTraceVault.InvoiceStatus.Open,
                NullTraceVault.InvoiceStatus.Released
            )
        );
        vault.cancelInvoice(id);
    }

    function test_GetInvoiceMissingReverts() public {
        vm.expectRevert(abi.encodeWithSelector(NullTraceVault.InvoiceNotFound.selector, 99));
        vault.getInvoice(99);
    }

    function test_PayMissingInvoiceReverts() public {
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(NullTraceVault.InvoiceNotFound.selector, 7));
        vault.payInvoice(7);
    }

    function test_GetUserInvoicesTracksBothParties() public {
        vm.prank(merchant);
        uint256 a = vault.createInvoice(payer, address(token), AMOUNT, "a");
        vm.prank(merchant);
        uint256 b = vault.createInvoice(payer, address(0), NATIVE_AMOUNT, "b");

        uint256[] memory merchantIds = vault.getUserInvoices(merchant);
        uint256[] memory payerIds = vault.getUserInvoices(payer);
        assertEq(merchantIds.length, 2);
        assertEq(payerIds.length, 2);
        assertEq(merchantIds[0], a);
        assertEq(merchantIds[1], b);
        assertEq(vault.getUserInvoices(stranger).length, 0);
    }

    function test_SelfInvoiceListedOnce() public {
        vm.prank(merchant);
        vault.createInvoice(merchant, address(token), AMOUNT, "self");
        assertEq(vault.getUserInvoices(merchant).length, 1);
    }

    function test_VaultStatsAcrossLifecycle() public {
        uint256 id = _openErc20();
        vm.prank(payer);
        vault.payInvoice(id);
        vm.prank(merchant);
        vault.releaseInvoice(id);

        uint256 id2 = _openNative();
        vm.prank(payer);
        vault.cancelInvoice(id2);

        NullTraceVault.VaultStats memory stats = vault.vaultStats();
        assertEq(stats.invoiceCount, 2);
        assertEq(stats.releasedCount, 1);
        assertEq(stats.cancelledCount, 1);
        assertEq(stats.openCount, 0);
        assertEq(stats.paidCount, 0);
    }

    function test_ReentrancyOnPayIsBlocked() public {
        ReentrantToken evil = new ReentrantToken();
        evil.mint(payer, AMOUNT);

        vm.prank(merchant);
        uint256 id = vault.createInvoice(payer, address(evil), AMOUNT, "reenter-pay");

        vm.prank(payer);
        evil.approve(address(vault), AMOUNT);
        evil.setAttack(address(vault), id, true, false);

        vm.prank(payer);
        vm.expectRevert();
        vault.payInvoice(id);
    }

    function test_ReentrancyOnReleaseIsBlocked() public {
        ReentrantToken evil = new ReentrantToken();
        evil.mint(payer, AMOUNT);

        vm.prank(merchant);
        uint256 id = vault.createInvoice(payer, address(evil), AMOUNT, "reenter-release");

        vm.prank(payer);
        evil.approve(address(vault), AMOUNT);
        vm.prank(payer);
        vault.payInvoice(id);

        evil.setAttack(address(vault), id, false, true);
        vm.prank(merchant);
        vm.expectRevert();
        vault.releaseInvoice(id);
    }

    function test_NativeReleaseToRejectingMerchantReverts() public {
        RejectEther rejector = new RejectEther();
        vm.prank(address(rejector));
        uint256 id = vault.createInvoice(payer, address(0), NATIVE_AMOUNT, "reject");

        vm.prank(payer);
        vault.payInvoice{value: NATIVE_AMOUNT}(id);

        vm.prank(address(rejector));
        vm.expectRevert(NullTraceVault.NativeTransferFailed.selector);
        vault.releaseInvoice(id);
    }

    function test_ReceiveRejectsBareNativeTransfers() public {
        vm.prank(payer);
        vm.expectRevert(NullTraceVault.UnexpectedNativeValue.selector);
        payable(address(vault)).transfer(1);
    }

    function testFuzz_CreateAndPayErc20(uint96 rawAmount) public {
        uint256 amount = bound(uint256(rawAmount), 1, token.DRIP_AMOUNT());
        vm.prank(merchant);
        uint256 id = vault.createInvoice(payer, address(token), amount, "fuzz");
        vm.prank(payer);
        token.approve(address(vault), amount);
        vm.prank(payer);
        vault.payInvoice(id);
        assertEq(token.balanceOf(address(vault)), amount);
        assertEq(uint256(vault.getInvoice(id).status), uint256(NullTraceVault.InvoiceStatus.Paid));
    }

    function testFuzz_NativePayRequiresExactValue(uint96 rawAmount, uint96 rawValue) public {
        uint256 amount = bound(uint256(rawAmount), 1, 5 ether);
        uint256 value = bound(uint256(rawValue), 0, 5 ether);
        vm.assume(value != amount);
        vm.deal(payer, 5 ether);

        vm.prank(merchant);
        uint256 id = vault.createInvoice(payer, address(0), amount, "fuzz-native");
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(NullTraceVault.WrongNativeAmount.selector, amount, value));
        vault.payInvoice{value: value}(id);
    }
}
