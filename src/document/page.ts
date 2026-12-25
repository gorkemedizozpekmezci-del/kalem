/** Page geometry; has to match `document.css`. CSS defines an inch as 96 px. */
const PX_PER_MM = 96 / 25.4;

export const PAGE_WIDTH_PX = 210 * PX_PER_MM;
export const PAGE_HEIGHT_PX = 297 * PX_PER_MM;
/** 297 mm minus 16 mm at the top and 22 mm for the footer. */
export const BODY_HEIGHT_PX = 259 * PX_PER_MM;
