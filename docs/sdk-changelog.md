# SDK changelog

What changed in the public API, the SDK and the CLI, newest first.

## 0.13.0

- The API's contract is its own package, `@seawatts/api-contracts`: every operation with its input and output schema. The SDK depends on it alone.
- Answers carry only the fields the contract names. `org.current` and `org.updateName` no longer return billing ids or metadata; `user.current` returns id, name, email, image and when the account was made; usage records leave out their metadata.
- The OpenAPI document describes each operation's answer, not only its input.
- First recorded release of these operations: `apiKeyUsage.recent`, `apiKeyUsage.stats`, `billing.getSubscriptionStatus`, `links.create`, `links.delete`, `links.get`, `links.list`, `links.setActive`, `org.current`, `org.updateName`, `orgMembers.all`, `user.current`.
