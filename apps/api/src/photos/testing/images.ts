// Invented images, including hostile ones.
import { crc32, deflateSync } from 'node:zlib';
import sharp from 'sharp';
import type { Sharp } from 'sharp';

export function canvas(width = 64, height = 48): Sharp {
  return sharp({ create: { width, height, channels: 3, background: { r: 120, g: 80, b: 40 } } });
}

export const GPS_MARKER = 'SECRET-HOME-ADDRESS';

/** A JPEG as a phone writes it: GPS, camera owner and XMP with the position. */
export function photoWithLocation(width = 64, height = 48): Promise<Buffer> {
  return canvas(width, height)
    .withExif({
      IFD0: { Artist: GPS_MARKER, Copyright: GPS_MARKER },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '37/1 23/1 280/10',
        GPSLongitudeRef: 'W',
        GPSLongitude: '6/1 0/1 140/10',
      },
    })
    .withXmp(
      `<?xml version="1.0"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="37,23.466N" exif:GPSMapDatum="${GPS_MARKER}"/></rdf:RDF></x:xmpmeta>`,
    )
    .jpeg()
    .toBuffer();
}

/** A PNG whose header declares a size that its few bytes of data do not have. */
export function pngDeclaring(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(1024))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
