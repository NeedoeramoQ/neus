// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

// NEUS testnet suite — NEE Muse. Testnet activity only.
// NEUS token is soulbound: wallet-to-wallet transfers revert. Transfers are
// allowed only to/from owner-whitelisted contracts (own pair/router/staking)
// so the token can live in its own pool while staying bound to holders.

contract NEUS {
    string public name = "NEE Muse";
    string public symbol = "NEUS";
    uint8 public decimals = 18;
    uint256 public totalSupply;
    address public owner;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => bool) public whitelisted; // pair/router/staking only
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed o, address indexed s, uint256 value);
    event Whitelisted(address indexed a, bool v);
    modifier onlyOwner() { require(msg.sender == owner, "not owner"); _; }
    constructor() { owner = msg.sender; }
    function setWhitelisted(address a, bool v) external onlyOwner {
        whitelisted[a] = v; emit Whitelisted(a, v);
    }
    function mint(address to, uint256 amt) external onlyOwner {
        totalSupply += amt; balanceOf[to] += amt;
        emit Transfer(address(0), to, amt);
    }
    function burn(uint256 amt) external {
        require(balanceOf[msg.sender] >= amt, "bal");
        balanceOf[msg.sender] -= amt; totalSupply -= amt;
        emit Transfer(msg.sender, address(0), amt);
    }
    function approve(address s, uint256 amt) external returns (bool) {
        allowance[msg.sender][s] = amt; emit Approval(msg.sender, s, amt);
        return true;
    }
    function _move(address from, address to, uint256 amt) internal {
        require(whitelisted[from] || whitelisted[to], "NEUS soulbound");
        require(balanceOf[from] >= amt, "bal");
        balanceOf[from] -= amt; balanceOf[to] += amt;
        emit Transfer(from, to, amt);
    }
    function transfer(address to, uint256 amt) external returns (bool) {
        _move(msg.sender, to, amt); return true;
    }
    function transferFrom(address from, address to, uint256 amt) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a != type(uint256).max) {
            require(a >= amt, "allow");
            allowance[from][msg.sender] = a - amt;
        }
        _move(from, to, amt); return true;
    }
}

contract NEUSNFT {
    string public name = "NEE Muse - NEUS";
    string public symbol = "NEUS";
    address public owner;
    uint256 public totalSupply;
    mapping(uint256 => address) public ownerOf;
    mapping(address => uint256) public balanceOf;
    mapping(uint256 => string) private _uri;
    event Transfer(address indexed from, address indexed to, uint256 indexed id);
    constructor() { owner = msg.sender; }
    function mint(address to, string calldata uri) external returns (uint256 id) {
        require(msg.sender == owner, "not owner");
        id = ++totalSupply;
        ownerOf[id] = to; balanceOf[to]++;
        _uri[id] = uri;
        emit Transfer(address(0), to, id);
    }
    function tokenURI(uint256 id) external view returns (string memory) {
        require(ownerOf[id] != address(0), "no token");
        return _uri[id];
    }
    // Soulbound: all transfers revert.
    function transferFrom(address, address, uint256) external pure {
        revert("NEUS NFT soulbound");
    }
    function safeTransferFrom(address, address, uint256) external pure {
        revert("NEUS NFT soulbound");
    }
    function approve(address, uint256) external pure { revert("NEUS NFT soulbound"); }
    function supportsInterface(bytes4 i) external pure returns (bool) {
        return i == 0x80ac58cd || i == 0x5b5e139f || i == 0x01ffc9a7;
    }
}

contract WrappedNative {
    string public name; string public symbol; uint8 public decimals = 18;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    event Transfer(address indexed f, address indexed t, uint256 v);
    event Approval(address indexed o, address indexed s, uint256 v);
    event Deposit(address indexed dst, uint256 amt);
    event Withdrawal(address indexed src, uint256 amt);
    constructor(string memory n, string memory s) { name = n; symbol = s; }
    function totalSupply() external view returns (uint256) { return address(this).balance; }
    function deposit() public payable {
        balanceOf[msg.sender] += msg.value; emit Deposit(msg.sender, msg.value);
    }
    receive() external payable { deposit(); }
    function withdraw(uint256 amt) external {
        require(balanceOf[msg.sender] >= amt, "bal");
        balanceOf[msg.sender] -= amt;
        (bool ok, ) = msg.sender.call{value: amt}("");
        require(ok, "send");
        emit Withdrawal(msg.sender, amt);
    }
    function approve(address s, uint256 amt) external returns (bool) {
        allowance[msg.sender][s] = amt; emit Approval(msg.sender, s, amt); return true;
    }
    function transfer(address to, uint256 amt) external returns (bool) {
        _move(msg.sender, to, amt); return true;
    }
    function transferFrom(address f, address to, uint256 amt) external returns (bool) {
        uint256 a = allowance[f][msg.sender];
        if (a != type(uint256).max) { require(a >= amt, "allow"); allowance[f][msg.sender] = a - amt; }
        _move(f, to, amt); return true;
    }
    function _move(address f, address to, uint256 amt) internal {
        require(balanceOf[f] >= amt, "bal");
        balanceOf[f] -= amt; balanceOf[to] += amt; emit Transfer(f, to, amt);
    }
}

interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
}

// Minimal Uniswap-V2-style pair (constant product, 0.3% fee, LP token).
contract NeusPair {
    string public name = "NEUS LP";
    string public symbol = "NEUS-LP";
    uint8 public decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    address public factory; address public token0; address public token1;
    uint112 private reserve0; uint112 private reserve1;
    uint256 public constant MINIMUM_LIQUIDITY = 1000;
    event Transfer(address indexed f, address indexed t, uint256 v);
    event Approval(address indexed o, address indexed s, uint256 v);
    event Mint(address indexed sender, uint256 a0, uint256 a1);
    event Burn(address indexed sender, uint256 a0, uint256 a1, address indexed to);
    event Swap(address indexed sender, uint256 a0In, uint256 a1In, uint256 a0Out, uint256 a1Out, address indexed to);
    event Sync(uint112 r0, uint112 r1);
    constructor() { factory = msg.sender; }
    function initialize(address t0, address t1) external {
        require(msg.sender == factory, "factory");
        require(token0 == address(0), "init");
        token0 = t0; token1 = t1;
    }
    function getReserves() public view returns (uint112, uint112) { return (reserve0, reserve1); }
    function _update(uint256 b0, uint256 b1) private {
        require(b0 <= type(uint112).max && b1 <= type(uint112).max, "overflow");
        reserve0 = uint112(b0); reserve1 = uint112(b1);
        emit Sync(reserve0, reserve1);
    }
    function _mintLP(address to, uint256 amt) private {
        totalSupply += amt; balanceOf[to] += amt; emit Transfer(address(0), to, amt);
    }
    function _burnLP(address from, uint256 amt) private {
        balanceOf[from] -= amt; totalSupply -= amt; emit Transfer(from, address(0), amt);
    }
    function approve(address s, uint256 amt) external returns (bool) {
        allowance[msg.sender][s] = amt; emit Approval(msg.sender, s, amt); return true;
    }
    function transfer(address to, uint256 amt) external returns (bool) {
        require(balanceOf[msg.sender] >= amt, "bal");
        balanceOf[msg.sender] -= amt; balanceOf[to] += amt;
        emit Transfer(msg.sender, to, amt); return true;
    }
    function transferFrom(address f, address to, uint256 amt) external returns (bool) {
        uint256 a = allowance[f][msg.sender];
        if (a != type(uint256).max) { require(a >= amt, "allow"); allowance[f][msg.sender] = a - amt; }
        require(balanceOf[f] >= amt, "bal");
        balanceOf[f] -= amt; balanceOf[to] += amt; emit Transfer(f, to, amt); return true;
    }
    function mint(address to) external returns (uint256 liquidity) {
        (uint112 r0, uint112 r1) = getReserves();
        uint256 b0 = IERC20Min(token0).balanceOf(address(this));
        uint256 b1 = IERC20Min(token1).balanceOf(address(this));
        uint256 a0 = b0 - r0; uint256 a1 = b1 - r1;
        if (totalSupply == 0) {
            liquidity = _sqrt(a0 * a1) - MINIMUM_LIQUIDITY;
            _mintLP(address(0xdead), MINIMUM_LIQUIDITY);
        } else {
            liquidity = _min(a0 * totalSupply / r0, a1 * totalSupply / r1);
        }
        require(liquidity > 0, "liq");
        _mintLP(to, liquidity);
        _update(b0, b1);
        emit Mint(msg.sender, a0, a1);
    }
    function burn(address to) external returns (uint256 a0, uint256 a1) {
        uint256 b0 = IERC20Min(token0).balanceOf(address(this));
        uint256 b1 = IERC20Min(token1).balanceOf(address(this));
        uint256 liq = balanceOf[address(this)];
        a0 = liq * b0 / totalSupply; a1 = liq * b1 / totalSupply;
        require(a0 > 0 && a1 > 0, "liq");
        _burnLP(address(this), liq);
        require(IERC20Min(token0).transfer(to, a0), "t0");
        require(IERC20Min(token1).transfer(to, a1), "t1");
        _update(IERC20Min(token0).balanceOf(address(this)), IERC20Min(token1).balanceOf(address(this)));
        emit Burn(msg.sender, a0, a1, to);
    }
    function swap(uint256 a0Out, uint256 a1Out, address to) external {
        require(a0Out > 0 || a1Out > 0, "out");
        (uint112 r0, uint112 r1) = getReserves();
        require(a0Out < r0 && a1Out < r1, "reserve");
        if (a0Out > 0) require(IERC20Min(token0).transfer(to, a0Out), "t0");
        if (a1Out > 0) require(IERC20Min(token1).transfer(to, a1Out), "t1");
        uint256 b0 = IERC20Min(token0).balanceOf(address(this));
        uint256 b1 = IERC20Min(token1).balanceOf(address(this));
        uint256 a0In = b0 > r0 - a0Out ? b0 - (r0 - a0Out) : 0;
        uint256 a1In = b1 > r1 - a1Out ? b1 - (r1 - a1Out) : 0;
        require(a0In > 0 || a1In > 0, "in");
        uint256 b0Adj = b0 * 1000 - a0In * 3;
        uint256 b1Adj = b1 * 1000 - a1In * 3;
        require(b0Adj * b1Adj >= uint256(r0) * uint256(r1) * 1000000, "k");
        _update(b0, b1);
        emit Swap(msg.sender, a0In, a1In, a0Out, a1Out, to);
    }
    function sync() external {
        _update(IERC20Min(token0).balanceOf(address(this)), IERC20Min(token1).balanceOf(address(this)));
    }
    function _min(uint256 x, uint256 y) private pure returns (uint256) { return x < y ? x : y; }
    function _sqrt(uint256 y) private pure returns (uint256 z) {
        if (y > 3) { z = y; uint256 x = y / 2 + 1;
            while (x < z) { z = x; x = (y / x + x) / 2; }
        } else if (y != 0) { z = 1; }
    }
}

contract NeusFactory {
    mapping(address => mapping(address => address)) public getPair;
    address[] public allPairs;
    event PairCreated(address indexed t0, address indexed t1, address pair, uint256 n);
    function allPairsLength() external view returns (uint256) { return allPairs.length; }
    function createPair(address a, address b) external returns (address pair) {
        require(a != b && a != address(0) && b != address(0), "tokens");
        (address t0, address t1) = a < b ? (a, b) : (b, a);
        require(getPair[t0][t1] == address(0), "exists");
        pair = address(new NeusPair());
        NeusPair(pair).initialize(t0, t1);
        getPair[t0][t1] = pair; getPair[t1][t0] = pair;
        allPairs.push(pair);
        emit PairCreated(t0, t1, pair, allPairs.length);
    }
}

// Minimal router: add/remove liquidity with native, buy/sell NEUS.
contract NeusRouter {
    address public factory; address public wrapped; address public neus;
    constructor(address f, address w, address n) { factory = f; wrapped = w; neus = n; }
    receive() external payable {}
    function pair() public view returns (address) {
        return NeusFactory(factory).getPair(neus, wrapped);
    }
    function addLiquidityETH(uint256 neusAmt) external payable returns (uint256 liq) {
        address p = pair(); require(p != address(0), "pair");
        require(IERC20Min(neus).transferFrom(msg.sender, p, neusAmt), "neus");
        WrappedNative(payable(wrapped)).deposit{value: msg.value}();
        require(IERC20Min(wrapped).transfer(p, msg.value), "wrap");
        liq = NeusPair(p).mint(msg.sender);
    }
    function removeLiquidityETH(uint256 liq) external returns (uint256 aNeus, uint256 aNative) {
        address p = pair();
        require(IERC20Min(p).transferFrom(msg.sender, p, liq), "lp");
        (uint256 a0, uint256 a1) = NeusPair(p).burn(address(this));
        bool neusIs0 = NeusPair(p).token0() == neus;
        aNeus = neusIs0 ? a0 : a1; aNative = neusIs0 ? a1 : a0;
        require(IERC20Min(neus).transfer(msg.sender, aNeus), "neus");
        WrappedNative(payable(wrapped)).withdraw(aNative);
        (bool ok, ) = msg.sender.call{value: aNative}("");
        require(ok, "eth");
    }
    function getAmountOut(uint256 amtIn, uint256 rIn, uint256 rOut) public pure returns (uint256) {
        uint256 inFee = amtIn * 997;
        return inFee * rOut / (rIn * 1000 + inFee);
    }
    function buyNEUS(uint256 minOut) external payable returns (uint256 out) {
        address p = pair();
        (uint112 r0, uint112 r1) = NeusPair(p).getReserves();
        bool neusIs0 = NeusPair(p).token0() == neus;
        (uint256 rIn, uint256 rOut) = neusIs0 ? (uint256(r1), uint256(r0)) : (uint256(r0), uint256(r1));
        out = getAmountOut(msg.value, rIn, rOut);
        require(out >= minOut, "slippage");
        WrappedNative(payable(wrapped)).deposit{value: msg.value}();
        require(IERC20Min(wrapped).transfer(p, msg.value), "wrap");
        NeusPair(p).swap(neusIs0 ? out : 0, neusIs0 ? 0 : out, msg.sender);
    }
    function sellNEUS(uint256 neusAmt, uint256 minNativeOut) external returns (uint256 out) {
        address p = pair();
        (uint112 r0, uint112 r1) = NeusPair(p).getReserves();
        bool neusIs0 = NeusPair(p).token0() == neus;
        (uint256 rIn, uint256 rOut) = neusIs0 ? (uint256(r0), uint256(r1)) : (uint256(r1), uint256(r0));
        out = getAmountOut(neusAmt, rIn, rOut);
        require(out >= minNativeOut, "slippage");
        require(IERC20Min(neus).transferFrom(msg.sender, p, neusAmt), "neus");
        NeusPair(p).swap(neusIs0 ? 0 : out, neusIs0 ? out : 0, address(this));
        WrappedNative(payable(wrapped)).withdraw(out);
        (bool ok, ) = msg.sender.call{value: out}("");
        require(ok, "eth");
    }
}

// Stackable LP staking: stake NEUS-LP, earn NEUS (funded by owner mint).
contract NeusStaking {
    address public lp; address public reward; address public owner;
    uint256 public rewardRate; // NEUS wei per second total
    uint256 public totalStaked; uint256 public lastUpdate; uint256 public accPerShare;
    mapping(address => uint256) public staked;
    mapping(address => uint256) public rewardDebt;
    mapping(address => uint256) public pendingStored;
    event Staked(address indexed u, uint256 amt);
    event Withdrawn(address indexed u, uint256 amt);
    event Claimed(address indexed u, uint256 amt);
    constructor(address _lp, address _reward, uint256 _rate) {
        lp = _lp; reward = _reward; rewardRate = _rate; owner = msg.sender;
        lastUpdate = block.timestamp;
    }
    function _update() internal {
        if (block.timestamp > lastUpdate && totalStaked > 0) {
            accPerShare += (block.timestamp - lastUpdate) * rewardRate * 1e18 / totalStaked;
        }
        lastUpdate = block.timestamp;
    }
    function pending(address u) public view returns (uint256) {
        uint256 acc = accPerShare;
        if (block.timestamp > lastUpdate && totalStaked > 0) {
            acc += (block.timestamp - lastUpdate) * rewardRate * 1e18 / totalStaked;
        }
        return pendingStored[u] + staked[u] * acc / 1e18 - rewardDebt[u];
    }
    function _settle(address u) internal {
        _update();
        pendingStored[u] = pending(u);
        rewardDebt[u] = staked[u] * accPerShare / 1e18;
    }
    function stake(uint256 amt) external {
        _settle(msg.sender);
        require(IERC20Min(lp).transferFrom(msg.sender, address(this), amt), "lp");
        staked[msg.sender] += amt; totalStaked += amt;
        rewardDebt[msg.sender] = staked[msg.sender] * accPerShare / 1e18;
        emit Staked(msg.sender, amt);
    }
    function withdraw(uint256 amt) external {
        require(staked[msg.sender] >= amt, "bal");
        _settle(msg.sender);
        staked[msg.sender] -= amt; totalStaked -= amt;
        rewardDebt[msg.sender] = staked[msg.sender] * accPerShare / 1e18;
        require(IERC20Min(lp).transfer(msg.sender, amt), "lp");
        emit Withdrawn(msg.sender, amt);
    }
    function claim() external returns (uint256 amt) {
        _settle(msg.sender);
        amt = pendingStored[msg.sender];
        pendingStored[msg.sender] = 0;
        if (amt > 0) require(IERC20Min(reward).transfer(msg.sender, amt), "reward");
        emit Claimed(msg.sender, amt);
    }
}
