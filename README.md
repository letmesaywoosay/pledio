# pledio — Wedding Film & Music Studio

Luxury wedding film, custom wedding song, interactive stained-glass mobile invitation, and NFC archive web studio.

## Pages
- `/` (`index.html`) — Brand Homepage
- `/index.html#basic`, `/index.html#signature` — theme line-up (the collection page was removed)
- `/pledio_objet.html` — 5 Curated Objets (Mobile Invitation, 300g Meal Tickets, Custom Wedding Song, NFC Mini CD, AI Upscale Studio)
- `/pledio_premium.html` — Monthly 10-Team Limited ALL-IN-ONE Package
- `/pledio_filmmaker.html` — Live 16:9 Studio & Virtual Wedding Hall Simulator
- `/pledio_invitation_demo.html` — 3D Stained-Glass Interactive Mobile Invitation Demo
- `/pledio_mypage.html` — My Studio (Unified Cart, Cross-Discount Checkout, RSVP Dashboard, NFC Archive)
- `/pledio_brand.html` — Brand Story & Craftsmanship
- `/pledio_support.html` — Customer Concierge, FAQ & Wedding Hall Guide
- `/pledio_legal.html` — Terms of Service, Privacy Policy & Refund/AI Policy

## Inquiry alerts
- `workers/inquiry-alert/` — Cloudflare Worker that emails new 1:1 inquiries to the owner. It is separate from the site: pushing to `main` does not deploy it.

## Admin
- `workers/admin/` — Cloudflare Worker for admin.pledio.studio (orders and inquiries), behind Cloudflare Access. It is also deployed separately; see the comment in `index.js`.
