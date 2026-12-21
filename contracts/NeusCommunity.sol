// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @title NeusCommunity — public testnet community NFT + governance signaling
/// @notice TESTNET ONLY. No monetary value, not for sale, no profit promised.
/// Anyone may mint ONE soulbound "NEE Muse - Community" NFT per wallet per
/// chain (free, you only pay testnet gas) and signal a vote on proposals.
/// Votes are signaling only — they move no funds and control nothing.
contract NeusCommunity {
    string public name = "NEE Muse - Community";
    string public symbol = "NEUSC";
    uint256 public totalSupply;
    mapping(uint256 => address) public ownerOf;
    mapping(address => uint256) public balanceOf;
    mapping(address => bool) public hasMinted;
    // proposalId => voter => voted ; proposalId => support => count
    mapping(uint256 => mapping(address => bool)) public hasVoted;
    mapping(uint256 => mapping(bool => uint256)) public voteCount;

    event Transfer(address indexed from, address indexed to, uint256 indexed id);
    event CommunityMint(address indexed minter, uint256 indexed id);
    event SignalingVote(address indexed voter, uint256 indexed proposalId, bool support);

    /// @notice Mint your one free soulbound community NFT. Testnet only.
    function mint() external returns (uint256 id) {
        require(!hasMinted[msg.sender], "already minted");
        hasMinted[msg.sender] = true;
        id = ++totalSupply;
        ownerOf[id] = msg.sender;
        balanceOf[msg.sender] = 1;
        emit Transfer(address(0), msg.sender, id);
        emit CommunityMint(msg.sender, id);
    }

    /// @notice Signal support/opposition on a proposal (1 vote per wallet).
    /// @dev Signaling only: no funds move, nothing is executed.
    function vote(uint256 proposalId, bool support) external {
        require(!hasVoted[proposalId][msg.sender], "already voted");
        hasVoted[proposalId][msg.sender] = true;
        voteCount[proposalId][support]++;
        emit SignalingVote(msg.sender, proposalId, support);
    }

    function tokenURI(uint256 id) external view returns (string memory) {
        require(ownerOf[id] != address(0), "no token");
        return "data:application/json;utf8,{\"name\":\"NEE Muse - Community\",\"description\":\"NEUS testnet community NFT. Soulbound, testnet only, no monetary value.\",\"image\":\"https://needoeramoq.github.io/neus/neus-logo.png\"}";
    }

    // Soulbound: all transfers/approvals revert.
    function transferFrom(address, address, uint256) external pure {
        revert("NEUSC soulbound");
    }
    function safeTransferFrom(address, address, uint256) external pure {
        revert("NEUSC soulbound");
    }
    function approve(address, uint256) external pure { revert("NEUSC soulbound"); }
    function supportsInterface(bytes4 i) external pure returns (bool) {
        return i == 0x80ac58cd || i == 0x5b5e139f || i == 0x01ffc9a7;
    }
}
