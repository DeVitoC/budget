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
3. Go to **More > Sharing** and create a household code.

## Add the second phone

1. Install the app the same way.
2. Enter your name and the household code, then tap **Join their budget**.
3. Keep both apps open until the budget appears.

## How syncing works

**Phone to phone (default).** Uses [Trystero](https://github.com/dmotz/trystero). Public relays help the phones find each other, then data goes directly between them. It only works while both apps are open. Some networks block direct connections; if that happens, use the same Wi-Fi or turn on the mailbox.

**Mailbox (optional).** Changes wait in Supabase until the other phone opens the app.

1. In a Supabase project, open the **SQL Editor**, paste in `supabase.sql`, and run it. It adds one table and two functions and changes nothing else.
2. In the app, go to **More > Sharing > Mailbox** and enter the project URL and the publishable (or anon) key. Never use the secret or service_role key.
3. The other phone picks up the setting the next time you connect.

Everything is encrypted on the phone with a key made from the household code. Supabase and the relays can't read it. If both people edit the same item, the newest edit wins.

If you lose both phones, the code alone can't bring your budget back unless the mailbox is on. Save a backup now and then from **More > Settings and backup**.

If a purchase matches one already there (same amount and envelope, within a day), the app asks before saving it. If both of you enter it while apart, Envelopes shows a note after the phones sync, and you choose whether to delete one or keep both.

## Updating

Upload the changed files and raise `VERSION` in `sw.js` (`budget-1` to `budget-2`). Close and reopen the app twice to get the new version.
