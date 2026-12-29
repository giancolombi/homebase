Feature: A copy of our data before any database change
  Whenever Homebase is about to change the shape of its database (a
  migration), it first copies every table into a spare copy inside the same
  database. If the copy cannot be made, the change is not applied. The five
  newest copies are kept.

  This guards against a change that damages data. It does not guard against
  losing the whole database, because the copy lives inside it.

  Scenario: A new database has nothing to copy
    Given an empty database
    When the first change is applied
    Then no copy is made
    And the change is applied

  Scenario: A copy is taken before a change
    Given a database holding a record named "kept"
    When a change that renames every record to "changed" is applied
    Then a copy exists holding the record as "kept"
    And the copy says which change it was taken before
    And the live record says "changed"

  Scenario: No change, no copy
    Given every change has already been applied
    When Homebase deploys again
    Then no new copy is made

  Scenario: Only the five newest copies are kept
    When six more changes are applied one after another
    Then five copies exist
    And the oldest copies are the ones that were dropped
    And nothing outside the copies was dropped

  Scenario: If the copy cannot be made, the change is not applied
    Given Homebase is not allowed to make a copy
    When a change is waiting
    Then the deploy step fails
    And the change is not applied
    And no new copy exists

  Scenario: A change that half exists is stopped, not recorded as applied
    Given a database whose changes are already recorded
    And a waiting change that adds one new table and one that already exists
    When it deploys
    Then the deploy step fails and names the file
    And nothing from that file was applied
    And the file is not recorded as applied
    And the data already there is untouched

  Scenario: A database older than the record of changes is recorded, not changed again
    Given a database that has tables but no record of changes yet
    When a change that makes one of those tables is waiting
    Then the step passes and records the change as already there
    And the table and its rows are untouched

  Scenario: The web service has no database and nothing to copy
    Given the web service, which holds no database address
    And holds the migration runner but none of the API's code
    When it deploys
    Then the step passes and says migrations were skipped
