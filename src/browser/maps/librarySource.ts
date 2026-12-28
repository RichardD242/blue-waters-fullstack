import type { Source } from "pmtiles";

/** a library map file read in ranges through the main process: a map id and a bounded range, nothing else */
export class LibrarySource implements Source {
  private readonly itemId: string;
  constructor(itemId: string) {
    this.itemId = itemId;
  }
  getKey() {
    return `fjord-map-${this.itemId}`;
  }
  async getBytes(offset: number, length: number) {
    const bytes: Uint8Array = await window.electron!.maps!.read(this.itemId, offset, length);
    return { data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
  }
}
