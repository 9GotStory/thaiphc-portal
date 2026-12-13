# Triage Labels

The Matt Pocock engineering skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used on `9GotStory/thaiphc-portal`.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (for example, "apply the AFK-ready triage label"), use the corresponding label string from the **Label in our tracker** column.

## Remote Label Safety

- **No automatic remote creation during bootstrap:** governance setup or repository bootstrap must never automatically create or mutate labels on a remote GitHub repository.
- **Explicit creation after Target Repository verification:** when adding a missing triage label for `/triage`, first confirm the Target Repository resolves to `9GotStory/thaiphc-portal` (`gh repo view --json nameWithOwner` and `git remote -v`), then create only the needed label explicitly with:

  ```bash
  gh label create <name> --repo 9GotStory/thaiphc-portal
  ```
