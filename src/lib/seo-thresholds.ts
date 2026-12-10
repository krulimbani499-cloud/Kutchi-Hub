// When is a landing page worth showing to Google? A page with too few businesses is "thin": it still works for visitors, but it is
// marked noindex,follow and left out of sitemap.xml. The pages and the sitemap both read these numbers, so they always agree.

/** City x category page (/category/<category>/<city>): indexed with at least this many published businesses. */
export const MIN_COMBO_INDEX = 2;

/** City page (/city/<city>): indexed with at least this many published businesses. */
export const MIN_CITY_INDEX = 3;
