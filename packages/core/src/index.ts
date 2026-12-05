export * from './types.ts';
export {
  FOODS,
  foodsFor,
  getFood,
  kcalForGrams,
  type DataConfidence,
  type Food,
  type FoodCategory,
  type Portion,
} from './foods.ts';
export {
  EXERCISES,
  SESSIONS,
  getExercise,
  planWorkoutWeek,
  type Exercise,
  type ExerciseKind,
  type PlannedBlock,
  type PlannedSession,
  type SessionId,
  type WeekSummary,
  type WorkoutLevel,
  type WorkoutOptions,
  type WorkoutSetting,
  type WorkoutWeek,
} from './workouts.ts';
export {
  SECTION_ORDER,
  SHOPPABLE_FOOD_IDS,
  SHOPPABLE_INGREDIENT_IDS,
  buildShoppingList,
  type ShoppingGroup,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingSection,
} from './shopping.ts';
export { INGREDIENTS, getIngredient, type Ingredient, type IngredientSource } from './ingredients.ts';
export {
  RECIPES,
  recipeKcal,
  recipeKcalPer100g,
  type OilLevel,
  type Recipe,
  type RecipeIngredient,
} from './recipes.ts';
export {
  mealSuggestions,
  planDay,
  planWeek,
  swapMeal,
  PROTEIN_OPTIONS,
  type ProteinChoice,
  TEMPLATES,
  type DayPlan,
  type MealSlot,
  type MealTemplate,
  type PlanOptions,
  type PlannedItem,
  type PlannedMeal,
} from './meals.ts';
export {
  dayNumber,
  expectedWeightKg,
  sortEntries,
  summariseProgress,
  validateEntry,
  type ProgressInput,
  type ProgressStatus,
  type ProgressSummary,
  type WeightEntry,
} from './progress.ts';
export {
  analyse,
  calculateBmi,
  calculateBmr,
  calculateMaintenanceKcal,
  classifyBmi,
  healthyWeightRange,
  ValidationError,
} from './analysis.ts';
