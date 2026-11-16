// Typed, application-oriented contract calls.
// evaluateTransaction for reads; submitAsync + getStatus for writes.

export async function evaluateTransaction(fnName: string, ...args: string[]): Promise<Uint8Array> {
  // TODO: const contract = await getContract();
  // return contract.evaluateTransaction(fnName, ...args);
  throw new Error(`evaluateTransaction(${fnName}) not yet implemented`);
}

export async function submitTransaction(fnName: string, ...args: string[]): Promise<{ transactionId: string; result: Uint8Array }> {
  // TODO:
  // const contract = await getContract();
  // const commit = await contract.submitAsync(fnName, { arguments: args });
  // const result = commit.getResult();
  // const status = await commit.getStatus();
  // if (!status.successful) throw new Error(`Tx ${status.transactionId} failed: ${String(status.code)}`);
  // return { transactionId: status.transactionId, result };
  throw new Error(`submitTransaction(${fnName}) not yet implemented`);
}
