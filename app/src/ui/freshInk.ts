/** The item that was just done, until its stamp has come down on the page of what is done. */
let fresh: string | null = null;

export const inkNext = (itemId: string | null) => (fresh = itemId);
export const freshInk = (): string | null => fresh;
