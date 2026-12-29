Feature: FoodLab integration
  The FoodLab tab on /meals integrates with the public FoodLab recipe
  repository. Users browse curated recipes, get matches based on
  ingredients they have at home, see per-member dietary versions
  (vegetarian / meat), rate recipes 1-5, and import any recipe into
  the family's local recipe library + weekly plan.

  Background:
    Given the user is signed in and has a family
    And the user is on /meals → FoodLab tab

  # ---- Browse / search ---------------------------------------------------

  Scenario: Recipes load from the FoodLab GitHub repo
    When the user opens FoodLab
    Then `foodlabSync` fetches the latest recipes
    And `foodlabRecipes` is populated in the store
    And `foodlabLastSynced` records the timestamp

  Scenario: Filter recipes by cuisine
    When the user filters by "Italian"
    Then only recipes with that cuisine tag render

  Scenario: Search recipes by name or ingredient
    When the user types "chicken"
    Then matching recipes (any field containing "chicken") are listed

  Scenario: A recipe card's buttons stay inside the card on a phone
    Given a recipe is shown on a phone-sized screen
    Then the stars, the "show more" arrow and "Add" are all inside the card
    And nothing is cut off by the card's edge

  # ---- Ingredient matcher -------------------------------------------------

  Scenario: Match recipes to ingredients I have
    When the user enters "chicken, garlic, rice" into the ingredient matcher
    Then recipes are ranked by the fraction of their ingredients I have
    And recipes with 100% coverage appear first

  # ---- Per-member dietary -----------------------------------------------

  Scenario: Member with noMeat sees the vegetarian version
    Given the current user has `memberDietary[currentUserId].noMeat = true`
    When they view a recipe that has both meat and veg variants
    Then the veg variant is selected by default

  Scenario: Member without noMeat sees the meat version
    Given the current user's dietary has `noMeat: false`
    Then the meat variant is selected by default

  Scenario: Edit dietary restrictions
    When the user opens DietaryEditor for a member
    And toggles noSoy, noDairy, noMeat
    And clicks save
    Then `memberDietary[memberId]` is updated in the store
    And subsequent recipe views honor the new restrictions

  # ---- Ratings -----------------------------------------------------------

  Scenario: Rate a recipe
    When the user clicks 4 stars on a recipe
    Then a `FoodLabRating` is added to `foodlabRatings` for that recipe
    And the recipe card displays the user's 4-star rating

  Scenario: Ratings influence future suggestions
    Given the user has rated several recipes
    When the meal-planner suggests recipes
    Then high-rated recipes are weighted more heavily
    (ranking is computed from `foodlabRatings`)

  # ---- Shared between phones ---------------------------------------------
  # Food restrictions and ratings used to be kept in one browser each. The
  # family's records hold them now, so both phones show the same ones.

  Scenario: A food restriction and a rating set on one phone show on another
    Given Alex turns on "No meat (vegetarian)" for themself on one phone
    And rates a recipe 4 stars there
    When Alex opens Homebase on another phone
    Then "No meat (vegetarian)" is on for Alex there too
    And the recipe shows 4 stars

  Scenario: What a phone already held is kept when sharing starts
    Given a phone holds "No soy", "no cilantro" and a 5-star rating from before sharing
    And the other phone has already shared "No dairy" for the same person
    When that phone next opens Homebase
    Then the family's records hold "No soy", "No dairy" and "no cilantro" for that person
    And the 5-star rating is in the family's records
    And opening Homebase again does not add the rating a second time

  Scenario: After sharing has started the family's records are what counts
    Given a phone has already sent the food settings it held
    And "No soy" is then turned off on the other phone
    When the first phone opens Homebase again
    Then "No soy" is off there too
    And it is not turned back on in the family's records

  Scenario: Food settings stay inside the family
    Given someone who is not in the family
    When they ask for the family's food settings, or try to change them
    Then they are refused
    And a person from another family cannot be given restrictions here
    And a rating that names a person from another family is kept without a name

  # ---- Import to library -------------------------------------------------

  Scenario: Import a FoodLab recipe to my library
    When the user clicks "Add to my recipes" on a FoodLab recipe
    Then `importFoodlabToMeals` creates a Recipe in the local store
    And the recipe shows up in the Recipes tab

  Scenario: Import the version that matches my dietary
    Given the user is vegetarian (`noMeat: true`)
    When they import a recipe with both variants
    Then `getRecipeVersionForMember` returns "veg"
    And the imported recipe stores the veg ingredients/steps
