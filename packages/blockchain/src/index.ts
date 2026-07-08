/**
 * @fundos/blockchain — wallet & on-chain settlement status.
 *
 * Reads the investor's wallet registry (rails, verification, balances) from
 * the platform DB (Prisma client injected to stay decoupled), and enriches
 * crypto wallets with **live on-chain balances** via ethers when an RPC URL
 * is configured (RPC_URL / RPC_URL_POLYGON / RPC_URL_ETHEREUM).
 */
import { JsonRpcProvider, formatEther } from 'ethers';

export type PaymentRailLabel = 'SEPA' | 'USDC (Polygon)' | 'Polygon' | 'Ethereum (MetaMask)';

export interface WalletRail {
  rail: string;
  verified: boolean;
  balance: number;
  /** True when `balance` was read live from chain (not the DB cache). */
  liveOnchain?: boolean;
}

export interface WalletStatus {
  rails: WalletRail[];
  source: 'db' | 'fallback';
}

export interface GetWalletStatusOptions {
  investorId?: string | undefined;
  /** Injected `@fundos/database` prisma client (typed loosely to stay decoupled). */
  prisma?: unknown;
}

interface WalletRow {
  rail: string;
  address: string;
  isVerified: boolean;
  balance: unknown;
}

interface PrismaLike {
  investorWallet: {
    findMany(args: unknown): Promise<WalletRow[]>;
  };
}

const RAIL_LABEL: Record<string, PaymentRailLabel> = {
  EUR_FIAT: 'SEPA',
  USDC: 'USDC (Polygon)',
  POLYGON: 'Polygon',
  ETHEREUM: 'Ethereum (MetaMask)',
};

/** rail enum → EVM network for on-chain reads (null = not on-chain). */
const RAIL_NETWORK: Record<string, 'ethereum' | 'polygon' | null> = {
  EUR_FIAT: null,
  USDC: 'polygon',
  POLYGON: 'polygon',
  ETHEREUM: 'ethereum',
};

const FALLBACK_RAILS: WalletRail[] = [
  { rail: 'SEPA', verified: true, balance: 48250 },
  { rail: 'USDC (Polygon)', verified: true, balance: 12500 },
  { rail: 'Ethereum (MetaMask)', verified: false, balance: 0 },
];

const num = (v: unknown): number => {
  const n = Number(v as number);
  return Number.isFinite(n) ? n : 0;
};

function rpcUrlFor(network: 'ethereum' | 'polygon'): string | undefined {
  if (network === 'ethereum') return process.env.RPC_URL_ETHEREUM ?? process.env.RPC_URL;
  return process.env.RPC_URL_POLYGON ?? process.env.RPC_URL;
}

/**
 * Live native balance (ETH / MATIC) for an address via JSON-RPC.
 * Returns null when no RPC is configured or the read fails.
 * (ERC-20 balances such as USDC would use a `balanceOf` contract call.)
 */
export async function getOnchainBalance(
  address: string,
  network: 'ethereum' | 'polygon' = 'polygon',
): Promise<number | null> {
  const url = rpcUrlFor(network);
  if (!url || !address) return null;
  try {
    const provider = new JsonRpcProvider(url);
    const wei = await provider.getBalance(address);
    return Number(formatEther(wei));
  } catch {
    return null;
  }
}

export async function getWalletStatus(opts: GetWalletStatusOptions = {}): Promise<WalletStatus> {
  try {
    const db = opts.prisma as PrismaLike | undefined;
    if (!db || !opts.investorId) throw new Error('missing prisma or investorId');

    const wallets = await db.investorWallet.findMany({ where: { investorId: opts.investorId } });
    if (!wallets.length) throw new Error('no wallets');

    const rails = await Promise.all(
      wallets.map(async (w): Promise<WalletRail> => {
        const network = RAIL_NETWORK[w.rail] ?? null;
        let balance = num(w.balance);
        let liveOnchain = false;
        if (network && w.address) {
          const live = await getOnchainBalance(w.address, network);
          if (live != null) {
            balance = live;
            liveOnchain = true;
          }
        }
        return { rail: RAIL_LABEL[w.rail] ?? w.rail, verified: w.isVerified, balance, liveOnchain };
      }),
    );

    return { rails, source: 'db' };
  } catch {
    return { rails: FALLBACK_RAILS, source: 'fallback' };
  }
}
