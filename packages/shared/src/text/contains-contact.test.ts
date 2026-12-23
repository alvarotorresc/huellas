import { describe, expect, it } from 'vitest';
import { containsContact } from './contains-contact.js';

describe('containsContact', () => {
  it.each([
    // Plain and grouped.
    '612345678',
    '612 345 678',
    '612.345.678',
    '612-345-678',
    '612 34 56 78',
    '61 23 45 67 8',
    '6 1 2 3 4 5 6 7 8',
    '6.1.2.3.4.5.6.7.8',
    '612_345_678',
    '612/345/678',
    '612 - 345 - 678',
    '612·345·678',
    '612   345   678',
    '612\n345\n678',
    '612,345,678',
    '612:345:678',
    '612..345..678',
    '612*345*678',
    '612 345 678 (tardes)',
    '612, 345, 678',
    '612, 34, 56, 78',
    '954 12 34 56',
    '954-12-34-56',
    '954.12.34.56',
    '(954) 123 456',
    '91 123 45 67',
    '900 123 456',
    // International prefix.
    '+34 612 345 678',
    '+34612345678',
    '(+34) 612-34-56-78',
    '0034 612 345 678',
    '34 612345678',
    '+44 7700 900123',
    '+123456789012345',
    '00 34 612345678 12',
    // Written with words.
    'seis uno dos tres cuatro cinco seis siete ocho',
    'Seis, uno, dos, tres, cuatro, cinco, seis, siete, ocho',
    'Seiscientos doce, treinta y cuatro, cincuenta y seis, setenta y ocho',
    'seiscientos doce 34 56 78',
    'seis-uno-dos-345-678',
    'nueve cinco cuatro doce treinta y cuatro cincuenta y seis',
    'seis uno dos, tres cuatro cinco, seis siete ocho',
    'SEIS UNO DOS TRES CUATRO CINCO SEIS SIETE OCHO',
    'novecientos cincuenta y cuatro, ciento veintitrés, cuatrocientos cincuenta y seis',
    'seis veintiuno cuarenta y cinco dieciséis veintidós',
    // Letters and unusual characters.
    '6OO 12 34 56',
    '6oo123456',
    '６１２ ３４５ ６７８',
    '6️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣',
    '612​345​678',
    // Inside a sentence.
    'Llámame al 612345678.',
    'tlf612345678',
    'Cojea, llámame al 6 12 34 56 78 por favor',
    'Visto el 12/03/2026, mi número es 612 345 678',
    'Lo vi a las 18:30. 612 345 678',
    'Tiene 3 años. Tel 954123456 (41010)',
    'chip 612345678',
    'chip 941000012345678 612345678',
    'Mi chip: 941000012345678, mi móvil: 612345678',
    '954-12-03-45',
    '612 345 678 - 2020-2021',
  ])('should find a phone number in "%s"', (text) => {
    expect(containsContact(text)).toBe(true);
  });

  it.each([
    'marta@example.com',
    'Escribe a marta.perez+toby@mail.example.co.uk',
    'MARTA@EXAMPLE.COM',
    'marta @ example . com',
    'marta@example . es',
    'marta@gmail',
    'marta(arroba)example.com',
    'marta [at] example.es',
    'marta arroba example punto com',
    'marta arroba example.com',
    'marta@example punto es',
  ])('should find an email address in "%s"', (text) => {
    expect(containsContact(text)).toBe(true);
  });

  it.each([
    'https://example.org/toby',
    'Mira http://example.org',
    'www.example.org',
    'www punto example punto com',
    'Más fotos en example.com',
    'Más fotos en example.es/toby',
    'Mira miweb.es',
    'EXAMPLE.COM',
    'instagram.com/toby',
    'bit.ly/toby',
    'wa.me/34612345678',
    't.me/toby',
    'miweb punto com',
    // Dots that are not the ASCII one.
    'evil。com/paga',
    'evil｡com',
    'Toby bit．ly/abc',
    'www․evil․com',
    // Endings that are not in the list, with a path.
    'evil.zip/paga',
    'Toby.xyz',
  ])('should find a link in "%s"', (text) => {
    expect(containsContact(text)).toBe(true);
  });

  it.each([
    '',
    'Se perdió el 12/03/2026 sobre las 18:30 cerca de la calle Betis.',
    'Visto el 12-03-2026 a las 09:05. Tiene 12 años y pesa 30 kg.',
    '12.03.2026, 18:30h',
    '2026-12-23 18:30',
    '12 03 2026 a las 18.30 h',
    '12-03-26',
    'Del 01/02 al 15/02, de 18:00-19:00',
    'Del 01/02/2026 al 15/02/2026',
    '01/02/2026 - 15/02/2026',
    'Entre las 18.00-19.30 lo vieron',
    'El 12/03 a las 18.30',
    '12/03 18h30',
    'Lo vi a las 7 de la tarde, sobre las 19 h',
    'Nació en 2019, esterilizado en 2020-2021',
    'Pesa 12,5 kg y mide 60 cm; 3 años',
    'Su chip es 941000012345678',
    'Chip 941 000 012 345 678',
    'chip: 981098100123456, 5 años',
    'El 941000012345678 es su número de chip, 2 años',
    'Microchip antiguo 123456789',
    'Calle Mayor 12, 3º 4ª, 41010 Sevilla',
    'Calle Betis 12, 3, 41010',
    'Tiene dos años y pesa cinco kilos',
    'Se asusta con uno, dos o tres perros',
    'Lleva una mancha en un ojo y tiene 3 o 4 años',
    'Su código es H-7K2QX',
    'Visto 3 veces: el 1, el 2 y el 3 de marzo',
    'Recompensa de 1.000 euros',
    'El punto es que no ladra.Es muy tímido',
    'Tiene una mancha.es muy cariñoso',
    'Es de color canela.No muerde',
    'Me lo encontré @ las 5',
    'Pesa una arroba',
    'Cojea de la pata trasera izquierda, collar rojo',
    'Perdido desde el 12/03 sobre las 20:00, 2 collares',
    'Sale 3 veces al día: 08:00, 14:00 y 21:00',
    'En la SE-30, km 12,5, junto al número 4',
    'Visto entre las 9 y las 10 del 3 de abril de 2026',
    'Portal 3, 2º B, 41010 Sevilla',
    'Lo vimos 2 veces, a las 7.30 y a las 8.15',
    'Visto el 3.4.2026',
    'Número de chip: 724 098 100 123 456',
    'Chip nº 941000012345678',
    '941 000012345678',
    'Tiene chip, el 724-098100123456',
    'Chip: 941-000-012345678',
    'Desde 2024/2025',
    'El lunes 23 de diciembre a las 18:30h aprox.',
    'Recompensa 500€. Perdido 12/03/2026 10:00',
  ])('should accept "%s"', (text) => {
    expect(containsContact(text)).toBe(false);
  });

  it.each(['a'.repeat(5000), '1 '.repeat(7), 'a.'.repeat(2000), `${'a-'.repeat(2000)}@`])(
    'should answer quickly on long input',
    (text) => {
      const start = performance.now();
      expect(containsContact(text)).toBe(false);
      expect(performance.now() - start).toBeLessThan(1000);
    },
  );
});
