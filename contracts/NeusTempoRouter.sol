// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
// Tempo has no native gas token / value transfers revert. Router variant:
// quote = pathUSD TIP-20 (6 decimals). Same pair/factory/staking as other chains.
interface IERC20Min2 {
    function transfer(address to, uint256 amt) external returns (bool);
    function transferFrom(address f, address to, uint256 amt) external returns (bool);
    function balanceOf(address a) external view returns (uint256);
}
interface INeusPair2 {
    function token0() external view returns (address);
    function getReserves() external view returns (uint112, uint112);
    function mint(address to) external returns (uint256);
    function burn(address to) external returns (uint256, uint256);
    function swap(uint256 a0Out, uint256 a1Out, address to) external;
}
interface INeusFactory2 { function getPair(address a, address b) external view returns (address); }

contract NeusTempoRouter {
    address public factory; address public quote; address public neus;
    constructor(address f, address q, address n) { factory = f; quote = q; neus = n; }
    function pair() public view returns (address) { return INeusFactory2(factory).getPair(neus, quote); }
    function addLiquidity(uint256 neusAmt, uint256 quoteAmt) external returns (uint256 liq) {
        address p = pair(); require(p != address(0), "pair");
        require(IERC20Min2(neus).transferFrom(msg.sender, p, neusAmt), "neus");
        require(IERC20Min2(quote).transferFrom(msg.sender, p, quoteAmt), "quote");
        liq = INeusPair2(p).mint(msg.sender);
    }
    function removeLiquidity(uint256 liq) external returns (uint256 aNeus, uint256 aQuote) {
        address p = pair();
        require(IERC20Min2(p).transferFrom(msg.sender, p, liq), "lp");
        (uint256 a0, uint256 a1) = INeusPair2(p).burn(address(this));
        bool neusIs0 = INeusPair2(p).token0() == neus;
        aNeus = neusIs0 ? a0 : a1; aQuote = neusIs0 ? a1 : a0;
        require(IERC20Min2(neus).transfer(msg.sender, aNeus), "neus");
        require(IERC20Min2(quote).transfer(msg.sender, aQuote), "quote");
    }
    function getAmountOut(uint256 amtIn, uint256 rIn, uint256 rOut) public pure returns (uint256) {
        uint256 inFee = amtIn * 997;
        return inFee * rOut / (rIn * 1000 + inFee);
    }
    function buyNEUS(uint256 quoteAmt, uint256 minOut) external returns (uint256 out) {
        address p = pair();
        (uint112 r0, uint112 r1) = INeusPair2(p).getReserves();
        bool neusIs0 = INeusPair2(p).token0() == neus;
        (uint256 rIn, uint256 rOut) = neusIs0 ? (uint256(r1), uint256(r0)) : (uint256(r0), uint256(r1));
        out = getAmountOut(quoteAmt, rIn, rOut);
        require(out >= minOut, "slippage");
        require(IERC20Min2(quote).transferFrom(msg.sender, p, quoteAmt), "quote");
        INeusPair2(p).swap(neusIs0 ? out : 0, neusIs0 ? 0 : out, msg.sender);
    }
    function sellNEUS(uint256 neusAmt, uint256 minQuoteOut) external returns (uint256 out) {
        address p = pair();
        (uint112 r0, uint112 r1) = INeusPair2(p).getReserves();
        bool neusIs0 = INeusPair2(p).token0() == neus;
        (uint256 rIn, uint256 rOut) = neusIs0 ? (uint256(r0), uint256(r1)) : (uint256(r1), uint256(r0));
        out = getAmountOut(neusAmt, rIn, rOut);
        require(out >= minQuoteOut, "slippage");
        require(IERC20Min2(neus).transferFrom(msg.sender, p, neusAmt), "neus");
        INeusPair2(p).swap(neusIs0 ? 0 : out, neusIs0 ? out : 0, msg.sender);
    }
}
