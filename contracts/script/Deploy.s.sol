// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MockUSDT} from "../src/MockUSDT.sol";
import {NullTraceVault} from "../src/NullTraceVault.sol";

/// @dev Aborts unless chainId is BSC Testnet (97).
contract Deploy is Script {
    uint256 internal constant BSC_TESTNET = 97;
    uint256 internal constant BSC_MAINNET = 56;

    function run() external {
        if (block.chainid == BSC_MAINNET) {
            revert("NullTrace: refusing BSC mainnet (56)");
        }
        if (block.chainid != BSC_TESTNET) {
            revert("NullTrace: refusing deploy; chainId is not BSC Testnet (97)");
        }

        vm.startBroadcast();
        MockUSDT token = new MockUSDT();
        NullTraceVault vault = new NullTraceVault();
        vm.stopBroadcast();

        console2.log("chainId", block.chainid);
        console2.log("MockUSDT", address(token));
        console2.log("NullTraceVault", address(vault));
    }
}
