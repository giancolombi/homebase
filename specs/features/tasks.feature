Feature: Tasks
  Family members share a task list grouped into categories. Each task can
  have a deadline, an assigned member, a recurrence, and a status. Default
  categories (Home, School, Work, Health, Errands) are seeded when the
  family is created.

  Background:
    Given the user is signed in and has a family
    And the user is on /tasks

  # ---- Empty / default state ---------------------------------------------

  Scenario: Default categories appear after onboarding
    Given the family was just created
    Then the categories sidebar lists "Home", "School", "Work", "Health", "Errands"

  Scenario: Empty task list shows the empty state
    Given no tasks exist for the family
    Then the page shows "No tasks yet" copy and a "+ Add task" button

  # ---- Create -------------------------------------------------------------

  Scenario: Create a task with category, deadline, and assignee
    When the user clicks "+ Add task"
    And fills "Title" with "Pay rent"
    And picks category "Home"
    And picks deadline "next Friday at 14:00"
    And assigns it to currentUser
    And clicks "Save"
    Then a row exists in `tasks` with the chosen attributes
    And the task appears in the list under "Home"
    And it appears at 14:00 on the calendar's next-Friday view

  Scenario: Create a task without a deadline
    When the user creates a task without setting a deadline
    Then the row is created with `deadline: null`
    And no chip appears on the calendar for that task

  Scenario: A task due today is not overdue
    Given a task whose deadline is today
    Then it is not marked overdue
    And a task whose deadline was yesterday shows "Overdue" before its date

  Scenario: A deadline reads as a day, also after a reload
    Given a task with a deadline
    Then the deadline shows as a weekday and date, such as "Tue, Dec 22"
    And it shows the same after the page is reloaded

  Scenario: Recurring tasks
    When the user creates a task with `recurrence: "weekly"`
    Then the row stores `recurrence` as "weekly"
    And the calendar surfaces an instance for each upcoming week

  # ---- Update / status ----------------------------------------------------

  Scenario: Mark a task done
    When the user clicks the checkbox next to a "todo" task
    Then `tasks.update` runs with `status: "done"`
    And the task moves to the "Done" group
    And its calendar chip disappears

  Scenario: Re-open a done task
    When the user un-checks a "done" task
    Then `status` flips back to "todo"
    And the calendar chip reappears

  Scenario: Edit a task's details
    When the user presses the pencil button on a task
    Then the "Edit Task" dialog opens with the task's details filled in
    When the user changes the title, category, people, deadline or recurrence
    And presses "Save Changes"
    Then the list shows the change at once
    And the change is still there after a reload

  Scenario: Clear a task's deadline
    Given a task with a deadline
    When the user empties the deadline in "Edit Task" and saves
    Then the task shows no date, also after a reload

  # ---- Delete -------------------------------------------------------------

  Scenario: Delete a task
    When the user presses "Delete Task" in the "Edit Task" dialog
    Then a confirmation names the task and says it cannot be undone
    When the user presses "Keep Task"
    Then the task is still in the list
    When the user presses "Delete Task" in the confirmation
    Then the task disappears from the list and the calendar
    And it stays gone after a reload

  # ---- Categories --------------------------------------------------------

  Scenario: Add a custom category
    When the user creates a category named "Garage"
    Then `task_categories` gets a new row
    And the sidebar lists "Garage" alongside the defaults

  Scenario: Filter by category
    When the user clicks "School" in the sidebar
    Then only tasks with `category_id` matching School are shown
    And the count badge updates accordingly

  # ---- Sync mechanics -----------------------------------------------------

  Scenario: A change that fails to save says so
    When a save request fails
    Then the screen keeps the change
    And a "Not saved" message says it will be gone after a reload
    And the next successful pull reconciles the state

  # ---- Who finished it ---------------------------------------------------

  Scenario: Finishing a task records who and when
    Given a task "Book the plumber"
    When I tick it done
    Then its row says "Done by you today"
    And the server has kept who finished it and when, also after a reload
    And changing its title, or saving it as done again, keeps both
    And nothing a browser sends can set who or when
    When I untick it
    Then the row no longer says who finished it
    And the server has cleared both

  Scenario: A task added already done is stamped too
    When a task is added with the status done
    Then the server has kept who added it as the one who finished it

  Scenario: A task finished before this was kept says nothing
    Given a task that was marked done before who and when were kept
    Then its row has no "Done by" line

  Scenario: The weekly sync lists what was finished, under who finished it
    Given I finished "Pay the water bill" today and "Call the school" is open
    When I open the weekly sync
    Then step 5 shows "Finished in the last 7 days" with my tasks under "You"
    And it lists titles only: nothing is counted or scored
    And "Call the school" is not listed there
    And with nothing finished in the last 7 days the list is not shown
