import mongoose, { Schema, Model } from "mongoose";

import {
    EligibilityNode,
    EligibilityField,
    EligibilityOperator,
} from "@/types/eligibility";

// ------------------------------
// Types
// ------------------------------

export interface SchemeDocument {
    name: string;
    slug: string;
    description: string;

    department: string;

    schemeType: "central" | "state";

    states: string[];

    eligibility: EligibilityNode;

    benefits: string[];

    documentsRequired: string[];

    applicationSteps: string[];

    officialUrl?: string;

    sourceUrl: string;

    originalSourceText?: string;

    lastVerifiedAt?: Date;

    status: "active" | "inactive" | "under_verification";
}

// ------------------------------
// Allowed fields and operators
// ------------------------------

const allowedFields: EligibilityField[] = [
    "age",
    "annualFamilyIncome",
    "state",
    "occupation",
    "gender",
    "category",
    "disabilityStatus",
];

const allowedOperators: EligibilityOperator[] = [
    "eq",
    "neq",
    "gt",
    "gte",
    "lt",
    "lte",
    "in",
    "notIn",
];

// ------------------------------
// Eligibility validation
// ------------------------------

function validateEligibilityNode(
    node: any,
    depth = 0
): boolean {
    // Prevent excessively deep nested conditions.
    if (depth > 10) return false;

    if (!node || typeof node !== "object" || Array.isArray(node)) {
        return false;
    }

    // Individual rule
    if (node.type === "RULE") {
        if (!allowedFields.includes(node.field)) {
            return false;
        }

        if (!allowedOperators.includes(node.operator)) {
            return false;
        }

        if (!("value" in node)) {
            return false;
        }

        if (
            node.value === null ||
            node.value === undefined ||
            typeof node.value === "object" && !Array.isArray(node.value)
        ) {
            return false;
        }

        if (
            Array.isArray(node.value) &&
            !node.value.every(
                (item: unknown) =>
                    typeof item === "string" ||
                    typeof item === "number"
            )
        ) {
            return false;
        }

        // Membership operators require an array.
        if (
            ["in", "notIn"].includes(node.operator) &&
            !Array.isArray(node.value)
        ) {
            return false;
        }

        // Numeric comparisons require a number.
        if (
            ["gt", "gte", "lt", "lte"].includes(node.operator) &&
            typeof node.value !== "number"
        ) {
            return false;
        }

        // Disability status must be boolean.
        if (
            node.field === "disabilityStatus" &&
            typeof node.value !== "boolean"
        ) {
            return false;
        }

        if (
            node.sourceReference !== undefined &&
            typeof node.sourceReference !== "string"
        ) {
            return false;
        }

        return true;
    }

    // AND / OR group
    if (node.type === "AND" || node.type === "OR") {
        if (
            !Array.isArray(node.conditions) ||
            node.conditions.length === 0
        ) {
            return false;
        }

        return node.conditions.every((condition: unknown) =>
            validateEligibilityNode(condition, depth + 1)
        );
    }

    return false;
}

// ------------------------------
// Scheme schema
// ------------------------------

const SchemeSchema = new Schema<SchemeDocument>(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },

        slug: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
        },

        description: {
            type: String,
            required: true,
        },

        department: {
            type: String,
            required: true,
        },

        schemeType: {
            type: String,
            enum: ["central", "state"],
            required: true,
        },

        states: {
            type: [String],
            default: [],
        },

        eligibility: {
            type: Schema.Types.Mixed,
            required: true,
            validate: {
                validator: (value: EligibilityNode) =>
                    validateEligibilityNode(value),
                message: "Invalid eligibility rule structure",
            },
        },

        benefits: {
            type: [String],
            default: [],
        },

        documentsRequired: {
            type: [String],
            default: [],
        },

        applicationSteps: {
            type: [String],
            default: [],
        },

        officialUrl: String,

        sourceUrl: {
            type: String,
            required: true,
        },

        originalSourceText: String,

        lastVerifiedAt: Date,

        status: {
            type: String,
            enum: [
                "active",
                "inactive",
                "under_verification",
            ],
            default: "under_verification",
        },
    },
    {
        timestamps: true,
    }
);

// ------------------------------
// Indexes
// ------------------------------

SchemeSchema.index({
    name: "text",
    description: "text",
});

SchemeSchema.index({
    schemeType: 1,
    states: 1,
});

const Scheme: Model<SchemeDocument> =
    mongoose.models.Scheme ||
    mongoose.model<SchemeDocument>("Scheme", SchemeSchema);

export default Scheme;