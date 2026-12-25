import FieldType from "../models/FieldType.js";
import constants from "../config/constants.json" with { type: 'json' };

export const seedFieldTypes = async () => {
    const defaultFieldTypes = constants["defaultFieldTypes"]

    try {
        const operations = defaultFieldTypes.map((field) => ({
            updateOne: {
                filter: { name: field.name },
                update: { $setOnInsert: field },
                upsert: true
            }
        }));

        const result = await FieldType.bulkWrite(operations);
        console.log(`FieldTypes seeded: ${result.upsertedCount} inserted.`);
    } catch (error) {
        console.error("Error seeding FieldTypes:", error);
    }
};
