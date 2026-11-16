// Drunix Gateway adapter - owns reusable Gateway/network/contract connections.
// Confirm exact SDK imports and gRPC/TLS config against the pinned drunix submodule version.
// See: drunix/drunix-network/asset-transfer-basic/application-gateway-typescript

export type GatewayConnection = {
  close: () => void;
};

let _connection: GatewayConnection | null = null;

export async function getGatewayConnection(): Promise<GatewayConnection> {
  if (_connection) return _connection;
  // TODO: initialize grpc client, connect with identity + signer from identity.ts
  // const client = await newGrpcConnection();
  // const gateway = connect({ client, identity, signer, ... });
  // _connection = gateway;
  throw new Error('Gateway not yet initialized. Implement after Drunix network is running.');
}

export function closeGateway() {
  _connection?.close();
  _connection = null;
}
