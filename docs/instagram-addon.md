# Instagram publishing add-on: brief

**Client request:** when a vehicle is listed on the platform, publish it to the Legit Luxury Cars Instagram page as well.

## What is built now (phase 1, no Meta setup needed)

- The CEO turns the add-on on in **Settings → Add-ons** and enters the Instagram handle.
- An **Instagram** page appears for the CEO and Operations. Inventory rows for listed cars get an **Instagram** button.
- A post can only be made from a car that is **already on the public catalogue** (Available, price approved, published). This keeps the existing price approval in force: nothing reaches Instagram that the catalogue would not show.
- The caption is drafted from public listing fields only (year, model, mileage, condition, body, location, asking price, public summary, hashtags). Cost, VIN, owner/consignor and internal notes are never used. Instagram's limits are checked: 2,200 characters and 30 hashtags.
- **Approval:** a post prepared by Operations is a *Draft* until the CEO approves it. A post the CEO prepares is approved straight away. Editing an approved caption sends it back to Draft. A post cannot be approved without a photo.
- **Posting:** copy the caption, download the photo, post in the Instagram app, then click **Record as posted** and paste the post link. Withdrawing a post closes it here. It still has to be deleted in Instagram.

So everything except the final "Share" press happens in the platform, and there is an audit trail of who prepared and approved each post.

## Phase 2: fully automatic publishing

Instagram allows automatic posting through Meta's **Instagram Graph API, content publishing**. To use it:

| Requirement | Detail |
|---|---|
| Account type | The Legit Luxury Cars Instagram account must be a **Professional account (Business or Creator)**. Personal accounts cannot publish through the API. |
| Meta app | A Meta developer app owned by the business, with **Meta Business verification** completed. |
| Permissions | `instagram_business_basic` and `instagram_business_content_publish` (Instagram Login). With Facebook Login instead: `instagram_basic`, `instagram_content_publish`, `pages_read_engagement`, and the Instagram account linked to a Facebook Page. Publishing for a real business account needs **Meta App Review** of these permissions. |
| Server | Required. The access token must stay secret, so publishing runs on a server (e.g. a Supabase Edge Function), never in the browser. The current app has no server. See the platform review. |
| Token | Long-lived tokens last about 60 days and have to be refreshed automatically. |
| Media | Photos must be at a **public HTTPS URL** and in **JPEG** (current stock photos are PNG, so they need converting on upload). Aspect ratio between 4:5 and 1.91:1. |
| Formats | Single image, carousel (up to 10 photos/videos: good for walk-around shots), Reels (video). Stories are supported for business accounts. |
| Limits | About 100 API-published posts per account per rolling 24 hours: far above dealership volume. |

*Meta changes these rules often. Check them against Meta's current Instagram Platform documentation before starting phase 2.*

**Recommended flow for phase 2:** keep the CEO approval step. When the CEO clicks **Approve**, the server publishes the post and stores the returned permalink, so **Record as posted** happens automatically. Optional: an "auto-approve" switch for the CEO, which posts the moment a car is published to the catalogue.

## To confirm with the client

1. The exact Instagram handle. (One seed listing mentions `@legitcars_lagos`. Is that the dealership's account?)
2. Is it a Professional (Business/Creator) account, and is it linked to a Facebook Page?
3. Who can administer the Meta Business account and complete business verification?
4. Fully automatic, or approve each post first? (Recommended: approve first.)
5. Single photo or carousel per car? Should Reels be included?
6. Caption style: the price in every post or "DM for price", standard hashtags, phone/WhatsApp number.
