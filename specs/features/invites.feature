Feature: Family invites
  Adult members are invited via email. The invite carries a 7-day JWT.
  When the recipient accepts, they're linked to the invited family
  member row and (optionally) booted from any prior family they were in.

  # ---- Send --------------------------------------------------------------

  Scenario: Sending an invite stores a token and emails the recipient
    Given an admin sends an invite to "alex@example.com"
    Then `POST /api/invite/send` is called
    And a JWT with `purpose: "invite"`, 7-day expiry, memberId/familyId/email is generated
    And it's stored on `family_members.invite_token` with `invite_sent_at = now()`
    And `sendInviteEmail` fires (or logs in dev) with a link to /accept-invite?token=<jwt>
    And the response says whether the email went out (`sent`) and carries the invite link

  Scenario: The sender can copy the invite link
    Given an adult member with an email who has not joined yet
    When someone presses "Send Invite" in Settings
    Then a dialog says "Invite sent" or "Email not sent", whichever is true
    And it shows the invite link with a "Copy link" button
    # So the invite can go by text or chat when email fails or goes unread.

  Scenario: An email the provider rejects is not reported as sent
    Given the email provider refuses the message (bad sender domain, bad key)
    When an invite is sent
    Then the response has `sent: false`
    And Settings shows "Email not sent" with the link to pass on by hand

  Scenario: Adding an adult does not promise an automatic email
    When someone adds an adult in onboarding or in Settings
    Then the screen says to send their invite from Settings
    And no email goes out until "Send Invite" is pressed

  Scenario: Send-invite when the invitee already has an account
    Given the invited email already corresponds to a Homebase user
    Then the normal invite email is sent (the accept page signs them in)
    And the existing account is NEVER auto-linked without their consent
    # Auto-linking would let anyone pull an existing user into their family
    # just by knowing their email address.

  Scenario: Only family members can send invites for a family
    Given the caller is authenticated but not a member of the target family
    When they call `POST /api/invite/send`
    Then the API returns 403 with "Not a member of this family"

  # ---- Verify (the accept-invite page calls this on load) ----------------

  Scenario: Verify a valid token
    When the accept page calls `GET /api/invite/verify?token=<jwt>`
    Then the response includes the inviter's family name + the inviter's display name
    And whether the recipient already has an account
    And whether they currently belong to another family

  Scenario: Verify an expired token
    When the JWT is expired
    Then the API returns 400 with "Invite has expired"

  Scenario: Verify a token whose member status is already "accepted"
    Then the API returns 400 with "Invite already accepted"

  # ---- Opening the link while signed in ------------------------------------

  Scenario: The invite opens while signed in as the invited person
    Given the invited person is already signed in to Homebase
    When they open the invite link
    Then the page shows the family they are invited to
    And they join with one button, without typing a password

  Scenario: The invite opens while signed in as someone else
    Given a person signed in under a different email opens the invite link
    Then the page says who the invite was sent to and who is signed in
    And "Sign out and continue" signs them out and shows the join form

  Scenario: The invite opens before onboarding is finished
    Given the invited person signed up but has not set up a family
    When they open the invite link
    Then the invite page shows instead of the onboarding wizard

  # ---- Accept ------------------------------------------------------------

  Scenario: Accept as a brand-new user
    When the recipient creates an account via the accept-invite page
    And `POST /api/invite/accept` runs authenticated as that new account
    Then `family_members.user_id` is set to the caller's own user id
    And `invite_status` flips to "accepted"
    And `invite_token` is cleared (a replayed token is rejected afterwards)
    And the family owner receives an "X joined Y on Homebase" email

  Scenario: Accept requires the invited email's own account
    Given the caller is authenticated under a different email than the invite
    When they call `POST /api/invite/accept`
    Then the API returns 403 with "This invite was sent to a different email address"

  Scenario: A replayed invite token is rejected
    Given an invite that has already been accepted
    When anyone presents the same (still cryptographically valid) JWT again
    Then the API returns 400 — the token no longer matches the member row

  Scenario: Accept as an existing user not currently in any family
    When an existing Homebase user clicks accept
    Then they're linked to the new family
    And no detach step runs

  Scenario: Accept when the recipient is already in another (non-owned) family
    Given the recipient currently belongs to family A as a non-owner member
    When they accept the new invite
    Then their previous membership is detached (user_id = NULL on family A's row)
    And they're linked to family B

  Scenario: Someone who set up a family alone can leave it and join
    Given the recipient owns family A, nobody else signs in to it, and it has no linked bank
    When they open the invite to family B
    Then the page says joining leaves family A behind and nothing moves over
    And accepting links them to family B
    And family A's data is left in place, not deleted

  Scenario: An owner cannot leave a family other adults use
    Given the recipient owns family A and another adult signs in to it
    When they open or accept an invite to family B
    Then they see that other adults use family A, so they can't leave it
    And nothing changes

  Scenario: An owner cannot leave a family with a linked bank
    Given the recipient owns family A and a bank is linked to it
    When they open or accept an invite to family B
    Then they are told to unlink the banks first
    And nothing changes

  Scenario: Leaving one family and joining another happen together
    When accepting an invite moves a person from family A to family B
    Then both changes are saved in one database transaction
    And a failure leaves them in family A

  Scenario: Accept with an invalid token
    When the JWT signature is wrong
    Then the API returns 400 with "Invalid invite token"
    And no DB change happens
