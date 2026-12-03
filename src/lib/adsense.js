// Google AdSense: the publisher number and the two lines every public page carries in its <head>.
// Google asks for the script on each page of the site, and the same number goes in /ads.txt. The meta line is Google's second way of
// recognising the site as the owner's, so the check works whichever of the two Google looks for.
// One place for the number: scripts/apply-adsense.mjs puts these lines in the pages kept as files, the Worker's page builders add them
// to the pages made from the database, and scripts/test-adsense.mjs checks both, and ads.txt.
export const ADSENSE_CLIENT = 'ca-pub-8774310458350293';
export const ADSENSE_HEAD = `<meta name="google-adsense-account" content="${ADSENSE_CLIENT}">\n<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}" crossorigin="anonymous"></script>`;
