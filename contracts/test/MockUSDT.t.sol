// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockUSDT} from "../src/MockUSDT.sol";

contract MockUSDTTest is Test {
    MockUSDT internal token;
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);

    function setUp() public {
        token = new MockUSDT();
    }

    function test_Metadata() public view {
        assertEq(token.name(), "NullTrace Test USDT");
        assertEq(token.symbol(), "tUSDT");
        assertEq(token.decimals(), 6);
        assertEq(token.DRIP_AMOUNT(), 500 * 10 ** 6);
        assertEq(token.FAUCET_COOLDOWN(), 1 hours);
    }

    function test_FaucetDripsFiveHundred() public {
        vm.prank(alice);
        uint256 dripped = token.faucet();
        assertEq(dripped, 500 * 10 ** 6);
        assertEq(token.balanceOf(alice), 500 * 10 ** 6);
        assertEq(token.totalSupply(), 500 * 10 ** 6);
        assertEq(token.lastFaucetAt(alice), block.timestamp);
    }

    function test_FaucetCooldownReverts() public {
        vm.prank(alice);
        token.faucet();
        uint256 readyAt = block.timestamp + token.FAUCET_COOLDOWN();

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(MockUSDT.FaucetCooldownActive.selector, readyAt));
        token.faucet();
    }

    function test_FaucetSucceedsAfterCooldown() public {
        vm.startPrank(alice);
        token.faucet();
        vm.warp(block.timestamp + token.FAUCET_COOLDOWN());
        token.faucet();
        vm.stopPrank();
        assertEq(token.balanceOf(alice), 1000 * 10 ** 6);
    }

    function test_FaucetIsPerAddress() public {
        vm.prank(alice);
        token.faucet();
        vm.prank(bob);
        token.faucet();
        assertEq(token.balanceOf(alice), token.DRIP_AMOUNT());
        assertEq(token.balanceOf(bob), token.DRIP_AMOUNT());
    }

    function test_NextFaucetClaimAt() public {
        assertEq(token.nextFaucetClaimAt(alice), 0);
        vm.prank(alice);
        token.faucet();
        assertEq(token.nextFaucetClaimAt(alice), block.timestamp + 1 hours);
        vm.warp(block.timestamp + 1 hours);
        assertEq(token.nextFaucetClaimAt(alice), 0);
    }

    function test_TransferAndApprove() public {
        vm.prank(alice);
        token.faucet();

        vm.prank(alice);
        token.approve(bob, 100 * 10 ** 6);

        vm.prank(bob);
        token.transferFrom(alice, bob, 40 * 10 ** 6);

        assertEq(token.balanceOf(alice), 460 * 10 ** 6);
        assertEq(token.balanceOf(bob), 40 * 10 ** 6);
        assertEq(token.allowance(alice, bob), 60 * 10 ** 6);
    }

    function test_TransferRevertsOnInsufficientBalance() public {
        vm.prank(alice);
        vm.expectRevert(MockUSDT.InsufficientBalance.selector);
        token.transfer(bob, 1);
    }

    function test_TransferFromRevertsOnInsufficientAllowance() public {
        vm.prank(alice);
        token.faucet();
        vm.prank(bob);
        vm.expectRevert(MockUSDT.InsufficientAllowance.selector);
        token.transferFrom(alice, bob, 1);
    }

    function testFuzz_FaucetAlwaysMintsDrip(address recipient) public {
        vm.assume(recipient != address(0));
        vm.prank(recipient);
        token.faucet();
        assertEq(token.balanceOf(recipient), token.DRIP_AMOUNT());
    }
}
