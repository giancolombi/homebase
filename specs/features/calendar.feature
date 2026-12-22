Feature: Calendar — events, day/week view, task overlay
  The Calendar page renders a day or week view with a swimlane per family
  member. Events come from three sources merged together: locally-created
  Homebase events, task deadlines, and externally-synced events from
  Google/Outlook/iCloud.

  Background:
    Given the user is signed in and has at least one family member
    And the user is on /calendar

  # ---- View modes ---------------------------------------------------------

  Scenario: Default day view
    Then the page shows "Day" toggled active
    And the visible time window is 6 AM through 9 PM
    And the date label reads today's date

  Scenario: Switch to week view
    When the user clicks the "Week" toggle
    Then 7 days from Monday are shown side-by-side
    And the date label reads "<Mon date> – <Sun date>"

  Scenario: Navigate by day in day view
    When the user clicks the right chevron
    Then the date advances one day
    And the "Today" label hides if the new date isn't today

  Scenario: Navigate by week in week view
    When the user clicks the right chevron in week view
    Then the visible range shifts forward 7 days

  Scenario: "Today" link returns to today's date
    Given the user has navigated forward several days
    When they click "Today"
    Then the date label resets to today

  # ---- Add event ----------------------------------------------------------

  Scenario: Open Add Event dialog from header
    When the user clicks "+ Event" in the header
    Then the AddEventDialog opens
    And the date defaults to the currently-viewed day
    And no time is preselected

  Scenario: Open Add Event dialog from a slot click
    When the user clicks the 9 AM slot in day view
    Then the AddEventDialog opens with start time preset to 09:00

  Scenario: Create a timed event
    When the user fills the dialog
      | Title       | Coffee with Alex |
      | Date        | today            |
      | Start time  | 10:00            |
      | End time    | 10:30            |
      | Member      | currentUser      |
    And clicks "Save"
    Then a new event is added to the store
    And `POST /api/calendar/events` mirrors it to the backend
    And the event renders on the day view at 10:00 with 30-min height
    And the event uses the assigned member's color

  Scenario: Created events are visible to the whole family
    Given the user created an event on this device
    When any family member loads the calendar on any device
    Then the event is pulled from the server (`GET /api/calendar/events`)
    # Events used to live only in this browser's localStorage — invisible
    # to the partner the shared calendar exists for.

  Scenario: A repeating event shows on every day it repeats
    Given an event set to repeat every week
    Then it shows on its first day
    And it does not show on the days in between
    And it shows on the same weekday of every later week, in the day and week views
    And it still shows weeks later on a device that loads the calendar fresh from the server
    # It used to show on its first day only.

  Scenario: Daily and monthly events
    Given an event set to repeat every day
    Then it shows on every day from its first
    Given an event set to repeat every month on the 31st
    Then it shows on the 31st, or on the last day of a shorter month

  Scenario: Editing or deleting a repeating event covers every day it repeats
    Given an event that repeats
    When the user opens it from any day it shows on
    Then "Edit Event" says that changes apply to every day it repeats
    And the event keeps the date it first happened on
    When the user presses "Delete Event"
    Then the confirmation says every day it repeats will be removed

  Scenario: Edit a Homebase event
    Given an event made in Homebase
    When the user presses the event on the day or week view
    Then the "Edit Event" dialog opens with the event's details filled in
    When the user changes the title, description, date, time or recurrence
    And presses "Save Changes"
    Then the calendar shows the change at once
    And the change survives a reload with cleared local storage

  Scenario: Move an event to another family member
    Given a family with more than one member
    When the user picks another person under "Assign to" in "Edit Event"
    And presses "Save Changes"
    Then the event belongs to that person, also after a reload
    And the server refuses a person who is not in this family

  Scenario: Delete a Homebase event
    When the user presses "Delete Event" in the "Edit Event" dialog
    Then a confirmation names the event and says it cannot be undone
    When the user presses "Keep Event"
    Then the event is still on the calendar
    When the user presses "Delete Event" in the confirmation
    Then the event disappears from the calendar
    And it stays gone after a reload with cleared local storage

  Scenario: Synced events and task chips are not editable here
    Given an event synced from Google or Outlook, or a task chip
    Then pressing it does not open the "Edit Event" dialog

  Scenario: Create an all-day event
    When the user enables "All day"
    And saves a "Family vacation" event for today
    Then the event renders as a full-width all-day chip at the top of the day

  # ---- Task deadlines as events ------------------------------------------

  Scenario: Tasks with deadlines appear on the calendar
    Given a task "Pay rent" with deadline today at 14:00 and status "todo"
    Then a 📋 chip titled "Pay rent" renders at 14:00
    And the chip is styled with the assigned member's color

  Scenario: Done tasks don't clutter the calendar
    Given a task with deadline today and status "done"
    Then no chip for that task appears on the calendar

  Scenario: Task deadline without a time defaults to 09:00
    Given a task with `deadline` but no `deadlineTime`
    Then the chip renders at 09:00 with a 1-hour height

  # ---- External events ---------------------------------------------------

  Scenario: Google events appear with a 📅 prefix
    Given a synced Google event "Standup" exists for today at 09:30
    Then a chip "📅 Standup" renders at 09:30

  Scenario: Outlook events appear with a 📆 prefix
    Given a synced Outlook event "Client review" exists for today at 14:00
    Then a chip "📆 Client review" renders at 14:00

  Scenario: Empty state when no members
    Given the user has no family members
    Then the calendar shows "Add family members to see calendars"
    And the day grid is hidden

  # ---- Event layout edge cases -------------------------------------------

  Scenario: Hour labels line up with the grid
    Given the day view
    Then each hour label sits level with that hour's row, for every person
    And an event at 9:00 starts level with the "9a" label
    And one person's all-day event does not push anyone's hours out of line

  Scenario: Events at the same time sit side by side
    Given two events for the same person at the same time
    Then both are visible next to each other in the day view
    And each can be pressed to open it

  Scenario: An event's words always fit inside its box
    Given a 15-minute event in the day view
    Then its title and its times share one line
    And no line of text is cut off by the box
    And a title too long for the box ends in "…"

  Scenario: Event spanning before 6 AM is clipped to the visible window
    Given an event 05:00 → 07:00
    Then it renders starting at 06:00
    And an up arrow before its times shows it began earlier

  Scenario: Event spanning past 9 PM is clipped to the visible window
    Given an event 20:00 → 23:00
    Then it renders ending at 22:00
    And a down arrow after its times shows it carries on

  Scenario: Midnight-spanning event is clipped to end-of-day
    Given an event 23:00 → 02:00 (next day)
    Then the original day's chip ends at 23:59
