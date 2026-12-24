/**
 * A Spanish number as people here read it out: three groups of three, without the
 * prefix. Any other number stays as it came. Links dial the number itself.
 */
export const spokenPhone = (phone: string): string =>
  phone.replace(/^\+34(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3');
