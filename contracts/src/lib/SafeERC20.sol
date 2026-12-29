// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IERC20Minimal {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @dev Accepts returning and non-returning BEP-20 tokens.
library SafeERC20 {
    error SafeERC20FailedOperation(address token);

    function safeTransfer(IERC20Minimal token, address to, uint256 amount) internal {
        _callOptionalReturn(token, abi.encodeCall(IERC20Minimal.transfer, (to, amount)));
    }

    function safeTransferFrom(IERC20Minimal token, address from, address to, uint256 amount) internal {
        _callOptionalReturn(token, abi.encodeCall(IERC20Minimal.transferFrom, (from, to, amount)));
    }

    function _callOptionalReturn(IERC20Minimal token, bytes memory data) private {
        (bool success, bytes memory returndata) = address(token).call(data);
        if (!success) revert SafeERC20FailedOperation(address(token));
        if (returndata.length > 0 && !abi.decode(returndata, (bool))) {
            revert SafeERC20FailedOperation(address(token));
        }
        if (address(token).code.length == 0) revert SafeERC20FailedOperation(address(token));
    }
}
