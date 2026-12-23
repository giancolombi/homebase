Feature: Goals carried through the year
  The family keeps a few goals for the year, each in one of its goal areas:
  Money, Health, Relationship, Family time, Home and help, Personal growth
  and Family business. A goal has an owner, a sentence that says how the
  family will know, one step for each quarter and a status in plain words.
  Once a quarter the family sits down for about 90 minutes and goes through
  them. Nothing is rated or scored.

  Background:
    Given I am signed in as an adult in a family

  Scenario: Goals start empty, with the goal areas offered
    When I open Home
    Then the "Goals" row says "None yet"
    When I open Goals
    Then I see "No goals for" this year "yet."
    And "Start with an area" offers the seven goal areas

  Scenario: Add a goal with an owner, a measure and a step for each quarter
    When I tap "Money" under "Start with an area"
    Then the form opens with the area "Money"
    When I name the goal "Save six months of costs"
    And choose the owner "You"
    And write how we will know: "Six months of costs in savings"
    And write a step for each quarter
    And press "Add goal"
    Then "Money" lists the goal as "On track", with "Owner: You"
    And shows how we will know and the four steps
    And it is still there after a reload
    And the "Goals" row on Home says "1 goal"

  Scenario: A goal can be shared, or owned by the other adult
    Given the family has a second adult, Alex
    When I add a goal without choosing an owner
    Then it shows "Owner: Shared"
    When I change its owner to "Alex"
    Then it shows "Owner: Alex"

  Scenario: A goal that is off track shows on Home
    Given the family has two goals
    When I change one goal's status to "Off track"
    Then it shows "Off track" on the Goals page
    And the "Goals" row on Home says "2 goals · 1 off track"

  Scenario: Letting a goal go keeps it on the list
    Given the family has one goal, in "Health"
    When I change its status to "Let go"
    Then it is still listed, marked "Let go"
    And "Health" is offered again under "Areas with no goal yet"
    And the "Goals" row on Home says "None yet"

  Scenario: Deleting a goal asks first
    Given the family has a goal
    When I press "Delete" in its form
    Then I am asked "Delete this goal?"
    When I press "Keep it"
    Then the goal is still listed
    When I press "Delete" and confirm
    Then the goal is gone, and still gone after a reload

  Scenario: Next year's goals are kept apart
    Given the family has a goal for this year
    When I press "Next year"
    Then I see "No goals for" next year "yet."
    When I add a goal there
    And press "Previous year"
    Then only this year's goal is listed

  Scenario: The quarterly review goes through each goal
    Given the family has a goal with a step for each quarter
    When I open the quarterly review from Goals
    Then it shows this quarter and says "Not done yet for this quarter"
    And the goal shows this quarter's step, its owner and how we will know
    When I press "Reached"
    And choose the status "Off track"
    Then the Goals page shows that step as reached and the goal as "Off track"

  Scenario: Marking the review done keeps its notes for next time
    Given the family has a goal
    When I write "Move the savings step to spring" in the review's wrap up
    And press "Mark this review done"
    Then I see "Review marked done"
    And the review says "Done on" today "by you"
    And the button now says "Save notes"
    When I press "Next quarter"
    Then "From last time" shows "Move the savings step to spring"
    And the notes box for that quarter is empty

  Scenario: The last quarter's review leads to next year's goals
    When I open the review for the last quarter of a year
    Then "Plan" next year "Set goals" is offered
    When I tap it
    Then Goals opens on next year

  Scenario: The server keeps the same rules, and keeps other families out
    Then a goal needs a year, a goal area from the list and a title
    And a goal has four steps, and an empty step is never reached
    And the owner must be an adult of this family
    And a review needs a quarter from 1 to 4
    And marking a review done twice keeps who did it first
    And another family can neither read, change, delete nor review my goals

  Scenario: Goals and the review fit a phone
    Given goals with long names, measures and steps
    When I open Goals and the quarterly review at 390 and at 320 pixels wide
    Then nothing sticks out sideways
    And every button is at least 44 pixels tall and fully on screen
