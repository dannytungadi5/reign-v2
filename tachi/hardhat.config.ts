import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
// Tachi variant: separate project so its size settings never touch the Regent build.
const config: HardhatUserConfig = {
  solidity: { version: "0.8.30", settings: { evmVersion: "cancun", optimizer: { enabled: true, runs: 1 }, viaIR: process.env.VIAIR !== "0" } },
  paths: { sources: "./contracts", tests: "./test", artifacts: "./artifacts", cache: "./cache" },
};
export default config;
