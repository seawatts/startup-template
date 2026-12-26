# A new app from this template

For a product with payments, email, organizations, an iPhone app or a browser extension. A smaller app starts from seacloud's own starter, which has less in it to look after.

The link comes first. Build the product after that.

1. Choose the name: 2 to 30 lowercase letters, digits and single hyphens. It becomes the address and the database schema.
2. `sc project create <name> --repository <owner>/<name>`, before the repository exists. That refuses a name that can't be used while there is nothing to clean up.
3. Make the copy, from an up-to-date checkout of the template:

   ```sh
   bun new-app tide-table --title 'Tide table' --host tide-table.<domain> \
     --repo <owner>/tide-table --to ../tide-table
   ```

   Add `--with` and what the app needs from the start, separated by commas: `ai` (model calls), `extension` (Chrome), `ios` (the iPhone app). Without it they stay behind, with everything that names them. To add one later, make a second copy with it and take its folder and the lines that name it from there (`parts` in `scripts/new-app.ts` lists them), then `bun install`.

   Payments and email are always in the code and off until the app has their keys ([hosting.md](hosting.md#what-a-server-needs)).

   The command writes the app's name, schema, address and repository where the template had its own, and installs the packages. Applied migrations change too, which is only right because this app's database is still empty.
4. Commit, make the repository private on GitHub, and push the first commit to `main`. The template itself is public; an app is not.
5. `sc deploy create <commit> --project <name>`, then `sc deploy list --project <name>` until it is `live`. Seacloud makes the database, the logins, sign-in, the cron key and the events address. There is nothing to fill in ([hosting.md](hosting.md)).
6. New apps are private: take a pass with `sc access pass <name>`, see that `/api/health` answers 200, and give the owner the link.
7. Keys of other services such as Stripe and Resend, when the app first needs them ([secrets.md](secrets.md)).
8. The project's rules, checks and schedules: the [project-setup skill](../../.claude/skills/project-setup/SKILL.md).

## What still says "template"

- The marketing pages: text, prices, testimonials, the apps it names and links in `apps/web-app/src/app/(marketing)/_lib/config.tsx`. Rewrite or remove them before the app is opened to anybody.
- The package scope `@seawatts/`, which nobody outside sees, except in the published SDK and CLI.
- The iPhone app and the extension, if you asked for them, which have names and ids of their own.
