declare module 'i2c-bus' {
  export class PromisifiedBus {
    sendByte(addr: number, byte: number): Promise<void>;
    writeI2cBlock(addr: number, cmd: number, length: number, buffer: Buffer): Promise<number>;
    close(): Promise<void>;
  }

  export function openPromisified(
    busNumber: number,
    options?: Record<string, unknown>,
  ): Promise<PromisifiedBus>;
}
