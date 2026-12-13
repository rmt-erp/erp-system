// /email-logs — the Email Logs page for EVERY signed-in user (each sees the emails they sent; a Super Admin sees
// everyone's). It lives outside /itinerary so it is not gated by the itinerary.view route permission; the API
// scopes the data to the caller. /itinerary/sent-email keeps working and shows the same page.
export { default } from "../itinerary/sent-email/page";
