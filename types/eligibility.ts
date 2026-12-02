export type EligibilityField =
    | "age"
    | "annualFamilyIncome"
    | "state"
    | "occupation"
    | "gender"
    | "category"
    | "disabilityStatus";

export type EligibilityOperator =
    | "eq"
    | "neq"
    | "gt"
    | "gte"
    | "lt"
    | "lte"
    | "in"
    | "notIn";

export type EligibilityValue =
    | string
    | number
    | boolean
    | string[]
    | number[];

export interface EligibilityRule {
    type: "RULE";
    field: EligibilityField;
    operator: EligibilityOperator;
    value: EligibilityValue;
    description?: string;
    sourceReference?: string;
}

export interface EligibilityGroup {
    type: "AND" | "OR";
    conditions: EligibilityNode[];
    description?: string;
}

export type EligibilityNode =
    | EligibilityRule
    | EligibilityGroup;