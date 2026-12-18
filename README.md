# Locked Route

An escrow for cross-border service deposits on Stellar, built so that the money can only ever leave to addresses fixed before the client pays.

- Testnet contract: [`CDPAJFVNVUYBDWG4BS2YUFPE4VJSDZGBKQANA2UM75E3FISWXDCSKEH3`](https://stellar.expert/explorer/testnet/contract/CDPAJFVNVUYBDWG4BS2YUFPE4VJSDZGBKQANA2UM75E3FISWXDCSKEH3)
- Evidence from a full demo run: [docs/DEMO-RUN.md](docs/DEMO-RUN.md)

Status: in development for Stellar Hacks: Full Orbit. The contract, its tests, the testnet deployment, the demo script and the website are done. The website is not hosted yet, and the full documentation is not written yet. This README will list exactly what is done and what is not before submission.

## Run it

Prerequisites:

- Rust 1.96.0 (installed automatically from `rust-toolchain.toml`)
- [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30.0.1
- Bash (on Windows, Git Bash)

Tests:

```
cargo test
```

Demo on testnet (about four minutes; creates new testnet accounts each run and writes `docs/DEMO-RUN.md`):

```
scripts/demo.sh
```

Add `--fresh` to deploy a new copy of the contract for that run instead of using the one in `deployments/testnet.json`.

Website (Node 22.12 or later; it reads the contract ID from `deployments/testnet.json`):

```
cd web
npm install
npm run dev
```

Then open http://localhost:5173. To act on a deal you need a Stellar wallet set to testnet, such as Freighter (Varial). Reading a deal needs no wallet.

Website checks: `npm test` (unit tests), `npm run test:testnet` (creates, funds and releases a real deal on testnet through the site's own code, about a minute).

## License

MIT. See [LICENSE](LICENSE).
