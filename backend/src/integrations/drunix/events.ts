// Handles commit events/status and reconnect behavior.

export async function startEventListener(): Promise<void> {
  // TODO: subscribe to block/chaincode events from the Drunix network
  // On commit event: call updateCommitStatus in transaction-tracker
  // On disconnect: reconnect with bounded retries
  console.warn('Event listener not yet implemented');
}

export async function stopEventListener(): Promise<void> {
  // TODO: unsubscribe and clean up
}
