Feature: Yearly planning
  Once a year, in late December, the adults sit down and plan the year. One
  page has the same seven steps every year, filled in from what the family
  already keeps. Each step opens the page where the work is done. Nothing is
  scored, and nothing is changed without one of the adults pressing a button.

  Background:
    Given I am signed in as an adult in a family

  Scenario: The page has seven steps for the year being planned
    When I open yearly planning
    Then it says which year is being planned: next year from November on
    And it lists seven steps: look back, goals, who owns what and cover,
      work hours, money, the rhythm, and wrap up
    And it says it is not done yet for that year

  Scenario: I look back and carry open goals over
    Given last year has a goal that is done, one let go, one on track
      and one off track
    When I open yearly planning
    Then step 1 says "4 goals: 1 done, 1 on track, 1 off track, 1 let go"
    And step 2 lists the two goals that are still open
    When I press "Carry over" on one of them
    Then the new year has that goal, on track, with fresh steps to write
    And last year's goal is left as it was
    And the row says it is in the new year, also after a reload
    And step 2 names the goal areas that still have no goal

  Scenario: Who owns what, and cover for when help is away
    Given an area that leans on a helper and has no cover plan
    And an area that leans on a helper and has a cover note
    When I open yearly planning
    Then step 3 sums the areas up in one line
    And it lists each area that leans on help with its cover plan,
      or says there is none yet

  Scenario: Work hours, money and the rhythm are shown as they stand
    When I open yearly planning
    Then step 4 says my work hours are not confirmed yet
    And step 5 says whether last month's money date is done
    And step 6 says each reminder of mine, or that there is none
    When I turn on my weekly sync reminder
    Then step 6 says when it goes out

  Scenario: I mark the year planned, and the notes are kept
    When I write what we decided and press "Mark the year planned"
    Then it says it was done today, by me
    And the notes are still there after a reload
    When I change the notes and press "Save notes"
    Then the new notes are kept and the day it was done does not change
    When I step to the next year
    Then its notes are empty
    And it shows this year's notes under "From last time"

  Scenario: Home offers yearly planning from November through January
    Given it is late December
    When I open Home
    Then the planning card has a "Yearly planning" row for next year
    And the row opens yearly planning for that year
    Given it is June
    Then Home has no "Yearly planning" row
    And Goals still links to yearly planning

  Scenario: Other families are kept out
    Then a request without a sign-in is refused
    And a year that is not a year, or notes that are too long, are refused
    And someone from another family can neither read nor mark our years

  Scenario: The page fits a phone
    Given long goal names and long helper notes
    When I open yearly planning on a phone 390 or 320 wide
    Then nothing runs off the side
    And every button is at least 44 high
