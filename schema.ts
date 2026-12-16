import { z } from "zod";
export const hash = z.string().regex(/^[0-9a-f]{64}$/);
const terms = z
  .object({
    recipient: z.string().regex(/^G[A-Z2-7]{55}$/),
    asset: z.string().regex(/^C[A-Z2-7]{55}$/),
    atomic: z
      .string()
      .regex(/^[1-9][0-9]{0,38}$/)
      .refine((v) => /^[1-9][0-9]{0,38}$/.test(v) && BigInt(v) < 2n ** 127n),
  })
  .strict();
export const responseProof=z.object({sha256:hash,bytes:z.number().int().nonnegative().safe(),media:z.enum(["application/json","text/plain","other"])}).strict();
export const merchantEvent=z.object({trace:z.uuid(),id:z.uuid(),at:z.iso.datetime(),protocol:z.enum(["mpp","x402"]),observation:z.object({kind:z.literal("response"),transaction:hash,resource:z.string().regex(/^\/[a-zA-Z0-9/_-]{0,100}$/),proof:responseProof}).strict()}).strict()
export type MerchantObservation=z.infer<typeof merchantEvent>["observation"]
export const event = z
  .object({
    trace: z.uuid(),
    id: z.uuid(),
    at: z.iso.datetime(),
    protocol: z.enum(["mpp", "x402"]),
    observation: z.discriminatedUnion("kind", [
      z
        .object({
          kind: z.literal("request"),
          resource: z.string().regex(/^\/[a-zA-Z0-9/_-]{0,100}$/),
        })
        .strict(),
      terms.extend({ kind: z.literal("challenge") }),
      z
        .object({
          kind: z.literal("receipt"),
          transaction: hash,
          check: z
            .enum(["mpp-credential-challenge", "x402-accepted-terms"])
            .optional(),
        })
        .strict(),
      z
        .object({
          kind: z.literal("delivery"),
          proof:responseProof.optional(),
          result: z.enum(["validated", "invalid", "failed"]),
        })
        .strict(),
    ]),
  })
  .strict();
export type Event = z.infer<typeof event>;
export type Transfer = z.infer<typeof terms> & {
  payer?: string;
  operationIndex?: number;
  eventIndex?: number;
  eventXdr?: string;
};
export type Ledger = {
  transaction: string;
  network?: string;
  closedAt?: string;
  ledger: number;
  status: "SUCCESS" | "FAILED";
  transfers: Transfer[];
};
