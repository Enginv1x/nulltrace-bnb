// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title MockUSDT
/// @notice Six-decimal tUSDT with a rate-limited 500 token faucet.
contract MockUSDT {
    string public constant name = "NullTrace Test USDT";
    string public constant symbol = "tUSDT";
    uint8 public constant decimals = 6;

    uint256 public constant DRIP_AMOUNT = 500 * 10 ** 6;
    uint256 public constant FAUCET_COOLDOWN = 1 hours;

    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public lastFaucetAt;

    event Transfer(address indexed from, address indexed to, uint256 amount);
    event Approval(address indexed owner, address indexed spender, uint256 amount);
    event FaucetDrip(address indexed recipient, uint256 amount, uint256 nextClaimAt);

    error ZeroAddress();
    error InsufficientBalance();
    error InsufficientAllowance();
    error FaucetCooldownActive(uint256 nextClaimAt);

    function faucet() external returns (uint256 dripped) {
        uint256 last = lastFaucetAt[msg.sender];
        if (last != 0 && block.timestamp < last + FAUCET_COOLDOWN) {
            revert FaucetCooldownActive(last + FAUCET_COOLDOWN);
        }
        lastFaucetAt[msg.sender] = block.timestamp;
        _mint(msg.sender, DRIP_AMOUNT);
        emit FaucetDrip(msg.sender, DRIP_AMOUNT, block.timestamp + FAUCET_COOLDOWN);
        return DRIP_AMOUNT;
    }

    function nextFaucetClaimAt(address account) external view returns (uint256) {
        uint256 last = lastFaucetAt[account];
        if (last == 0) return 0;
        uint256 readyAt = last + FAUCET_COOLDOWN;
        return block.timestamp >= readyAt ? 0 : readyAt;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        if (spender == address(0)) revert ZeroAddress();
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            if (allowed < amount) revert InsufficientAllowance();
            unchecked {
                allowance[from][msg.sender] = allowed - amount;
            }
        }
        _transfer(from, to, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) internal {
        if (to == address(0)) revert ZeroAddress();
        uint256 bal = balanceOf[from];
        if (bal < amount) revert InsufficientBalance();
        unchecked {
            balanceOf[from] = bal - amount;
            balanceOf[to] += amount;
        }
        emit Transfer(from, to, amount);
    }

    function _mint(address to, uint256 amount) internal {
        if (to == address(0)) revert ZeroAddress();
        totalSupply += amount;
        unchecked {
            balanceOf[to] += amount;
        }
        emit Transfer(address(0), to, amount);
    }
}
