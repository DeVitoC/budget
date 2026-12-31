# Household Budget

An envelope budget for two phones. It works offline, installs to the home screen, and syncs directly between phones. No budget data is stored in this repository.

**Never upload a budget data file or a backup here.** They hold real numbers and this repository is public.

## Put it online with GitHub Pages

1. On GitHub, create a new **public** repository, for example `budget`.
2. Choose **uploading an existing file** and drag in everything inside this folder, including the `icons` folder. Commit.
3. Open **Settings > Pages**. Under **Branch**, pick `main` and `/ (root)`, then **Save**.
4. After a minute or two the page shows your address: `https://YOUR-NAME.github.io/budget/`

## Set up the first phone

Install before you open your data. On iPhone, the installed app and Safari keep separate storage.

1. Open the address. iPhone (Safari): Share > **Add to Home Screen**. Android (Chrome): menu > **Install app** or **Add to Home screen**.
2. Open the app from its icon, enter your name, tap **Open a budget file**, and pick your data file.
3. Go to **More > Settings and backup** and tap **Enter real balances** to put in your starting amounts.
4. Go to **More > Sharing** and create a household code.

## Add the second phone

1. Install the app the same way.
2. Enter your name and the household code, then tap **Join their budget**.
3. The budget appears in a few seconds.

## How syncing works

**Mailbox.** Changes wait in a small Supabase table until the other phone opens the app. It's built in and on by default, so there's nothing to set up. Turn it off under **More > Sharing**.

**Phone to phone.** While both apps are open, data also goes directly between them, using [Trystero](https://github.com/dmotz/trystero). Public relays help the phones find each other. Some networks block direct connections; the mailbox covers those.

To use your own Supabase project, run `supabase.sql` in its **SQL Editor** (it adds one table and two functions and changes nothing else), then change `BOX` at the top of `app.js` to its URL and publishable key. Never use the secret or service_role key.

Everything is encrypted on the phone with a key made from the household code. Supabase and the relays can't read it. If both people edit the same item, the newest edit wins.

If you lose both phones, the code can bring back only what the mailbox last received. Save a backup now and then from **More > Settings and backup**.

If a purchase matches one already there (same amount and envelope, within a day), the app asks before saving it. If both of you enter it while apart, Envelopes shows a note after the phones sync, and you choose whether to delete one or keep both.

## Gig work

The **Gig** tab has a button at the top for each person. Tap **+ Add** to add someone.

Each person has their own:

- **Gas:** a set amount per day, a percent of what they earn, or none. Changing it leaves days already logged alone.
- **Goal per day:** optional.
- **List of what their pay covers.** Add items on their page. To pay a bill from someone's gig pay, open the bill and change **Paid from**.
- **Place for anything extra:** the emergency fund and then debts, or any envelope, including a new one of their own.

## Pay cards

Gig jobs that pay to their own card can each have one. On the gig page tap **Set up pay cards**, then split each day between them when you log it. Any job can be marked as cashed out to the bank, with its fee.

**In checking** leaves out money on the cards. Pick the card under **Paid with** when you spend from it. To move money later, tap the card and choose **Cash out or move money**.

## Updating

Upload the changed files and raise `VERSION` in `sw.js` (`budget-1` to `budget-2`). Close and reopen the app twice to get the new version.
