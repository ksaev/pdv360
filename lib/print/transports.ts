"use client";
// Transports vers une imprimante thermique ESC/POS depuis le navigateur.
// - Web Serial : USB (port série virtuel) ou Bluetooth SPP appairé — Chrome / Edge ordinateur.
// - Web Bluetooth : imprimantes BLE exposant une caractéristique en écriture — Chrome Android / ordinateur.
// - Application Android (Capacitor) : via un greffon natif « ThermalPrinter » s'il est installé (voir docs/IMPRESSION.md).
// Aucun de ces chemins n'est garanti sur tous les modèles : la page de test sert à valider un modèle.
import { rgbaToRaster } from "./escpos";

export type TransportKind = "serial" | "bluetooth" | "native";

/* Types minimaux (ces API ne sont pas dans lib.dom de toutes les versions de TypeScript). */
type SerialPortLike = { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; writable: WritableStream<Uint8Array> | null };
type BleChar = {
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithoutResponse?(v: BufferSource): Promise<void>;
  writeValueWithResponse?(v: BufferSource): Promise<void>;
  writeValue(v: BufferSource): Promise<void>;
};
type BleDevice = {
  name?: string;
  gatt: { connect(): Promise<{ getPrimaryServices(): Promise<{ getCharacteristics(): Promise<BleChar[]> }[]> }> };
};
type NativePrinter = { write(o: { data: number[] }): Promise<void> };

// Services GATT fréquemment exposés par les imprimantes thermiques BLE.
const BLE_SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
];

export function available(): Record<TransportKind, boolean> {
  if (typeof window === "undefined") return { serial: false, bluetooth: false, native: false };
  const n = navigator as unknown as Record<string, unknown>;
  const w = window as unknown as { Capacitor?: { Plugins?: Record<string, unknown> } };
  return { serial: "serial" in n, bluetooth: "bluetooth" in n, native: !!w.Capacitor?.Plugins?.ThermalPrinter };
}

let ble: BleChar | null = null;

async function viaSerial(data: Uint8Array, baudRate: number) {
  const serial = (navigator as unknown as { serial: { requestPort(): Promise<SerialPortLike>; getPorts(): Promise<SerialPortLike[]> } }).serial;
  const ports = await serial.getPorts();
  const port = ports[0] ?? (await serial.requestPort());
  await port.open({ baudRate });
  try {
    const writer = port.writable!.getWriter();
    await writer.write(data);
    writer.releaseLock();
  } finally {
    await port.close();
  }
}

async function bleCharacteristic(): Promise<BleChar> {
  if (ble) return ble;
  const bt = (navigator as unknown as { bluetooth: { requestDevice(o: unknown): Promise<BleDevice> } }).bluetooth;
  const device = await bt.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES });
  const server = await device.gatt.connect();
  for (const svc of await server.getPrimaryServices()) {
    for (const ch of await svc.getCharacteristics()) {
      if (ch.properties.writeWithoutResponse || ch.properties.write) {
        ble = ch;
        return ch;
      }
    }
  }
  throw new Error("aucune caractéristique d'écriture sur cet appareil Bluetooth");
}

async function viaBluetooth(data: Uint8Array) {
  const ch = await bleCharacteristic();
  const CHUNK = 180; // taille prudente (MTU)
  for (let i = 0; i < data.length; i += CHUNK) {
    const part = data.slice(i, i + CHUNK);
    try {
      if (ch.properties.writeWithoutResponse && ch.writeValueWithoutResponse) await ch.writeValueWithoutResponse(part);
      else if (ch.writeValueWithResponse) await ch.writeValueWithResponse(part);
      else await ch.writeValue(part);
    } catch (e) {
      ble = null; // connexion perdue : l'appareil sera redemandé
      throw e;
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

async function viaNative(data: Uint8Array) {
  const p = (window as unknown as { Capacitor: { Plugins: { ThermalPrinter: NativePrinter } } }).Capacitor.Plugins.ThermalPrinter;
  await p.write({ data: Array.from(data) });
}

export async function sendToPrinter(kind: TransportKind, data: Uint8Array, opts: { baudRate?: number } = {}) {
  if (kind === "serial") return viaSerial(data, opts.baudRate ?? 9600);
  if (kind === "bluetooth") return viaBluetooth(data);
  return viaNative(data);
}

/** Rend une image (SVG du logo de reçu) en raster 1 bit à la largeur voulue (points). */
export async function rasterizeImage(src: string, widthDots: number) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const width = Math.floor(widthDots / 8) * 8;
  const height = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * width));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return rgbaToRaster(ctx.getImageData(0, 0, width, height).data, width, height);
}
