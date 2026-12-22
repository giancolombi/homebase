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
