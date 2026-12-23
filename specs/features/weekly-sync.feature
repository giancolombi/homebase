Feature: Weekly sync
  A 15-minute page the two adults open together once a week. Every step is
  filled in from what the family already keeps in Homebase, so nobody has to
  prepare. It asks each adult to confirm their work for the next two weeks,
  shows what needs sorting out in the next seven days, and ends with a note
  to pick up next time.

  Background:
    Given I am signed in as an adult in a family

  Scenario: Home points to the weekly sync
    When I open Home
    Then I see "Weekly sync" with "Not done yet this week" and "Start"
    When I open it
    Then I see eight numbered steps: looking back, work, the next 7 days,
      anything to add, tasks, dinners, who owns what, and wrap up
    And with nothing entered yet, each step says so in plain words

  Scenario: Confirm the next two weeks during the sync
    Given my work is not confirmed for the next two weeks
    When I press "Confirm the next two weeks" under my name
    Then I see "Confirmed through" and the day two weeks from now
    And the work hours page says the same

  Scenario: Work changes, clashes and gaps in cover are listed
    Given I have a "Late" work change tomorrow from 17:00 to 20:00
    And I travel later in the week, and I own "Bills" with no cover
    When I open the weekly sync
    Then step 2 lists both work changes under my name
    When I add "Swim class tomorrow 6pm" in step 4 and say yes to it
    Then step 3 counts 1 event and lists "Swim class" as clashing with my work
    And step 3 lists "Bills" on each travel day with "No one covers this"

  Scenario: Late tasks and tasks with no one are listed
    Given a task was due yesterday
    And another task has no one assigned
    When I open the weekly sync
    Then step 5 lists the first under "Late" with the day it was due
    And the second under "No one yet"

  Scenario: Dinners and areas show what is missing
    Given no dinners are planned
    And the area "Laundry" has no owner, no written standard and no cover
    When I open the weekly sync
    Then step 6 says dinner is planned for 0 of the next 7 days
    And step 7 names "Laundry" under no owner, no written standard and no cover

  Scenario: Mark the sync done, with a note for next time
    When I write "Book the plumber" in the notes and press "Mark this week's sync done"
    Then I see "Weekly sync done"
    And the page says it was done this week, and by whom
    And the button now reads "Save notes"
    And Home says "Done this week"
    And after a reload my note is still in the box
    When I change the note and press "Save notes"
    Then I see "Notes saved"

  Scenario: Last time's note is waiting at the next sync
    Given last week's sync was done with the note "Ask Grandma about January"
    When I open the weekly sync this week
    Then I see "From last time" with that week and the note
    And this week still reads as not done

  Scenario: The server keeps the same rules
    When a week is sent that does not start on a Monday
    Then it is refused
    And notes longer than 1000 characters are refused
    And someone who is not signed in is refused
    And someone from another family cannot read or mark my weeks
    And saving a week again changes the note but keeps who marked it done and when

  Scenario: The weekly sync fits a phone
    Given long notes, long task names and long area names
    When I open the weekly sync on a screen 390 or 320 points wide
    Then nothing runs off the side of the page
    And every button is at least 44 points tall
