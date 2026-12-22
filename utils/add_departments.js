import dotenv from "dotenv";
import Department from "../models/Department.js";
dotenv.config();


// To add all imp departments in the database
const departments = [
    // Engineering & Academic Departments
    { name: "Computer Engineering", code: "COMP" },
    { name: "Information Technology", code: "IT" },
    { name: "Electronics and Telecommunication Engineering", code: "ENTC" },
    { name: "Mechanical Engineering", code: "MECH" },
    { name: "Civil Engineering", code: "CIVIL" },
    { name: "First Year Engineering", code: "FE" },
    { name: "Artificial Intelligence and Data Science", code: "AIDS" },

    // College & Administrative Cells
    { name: "Institute Administration", code: "INSTITUTE" },
    { name: "Administrative Office", code: "ADMINISTRATIVE" },
    { name: "Exam Cell", code: "EXAM_CELL" },
    { name: "Accounts Section", code: "ACCOUNTS" },
    { name: "Student Section", code: "STUDENT_SECTION" },
    { name: "Scholarship Section", code: "SCHOLARSHIP" },
    { name: "Training and Placement Cell", code: "TNP" },
    { name: "Central Library", code: "LIBRARY" },
    { name: "Hostel & Rector Office", code: "HOSTEL" },
    { name: "Sports & Gymkhana", code: "SPORTS" },
];

export const seedDB = async () => {
    try {
        // Uses MONGO_URI from .env, or falls back to local campusdesk DB
        // const uri = process.env.MONGO_URI || "mongodb://localhost:27017/campusdesk";
        // await mongoose.connect(uri);
        // console.log("Connected to MongoDB...");

        // insertMany with ordered: false skips duplicates if you run this twice
        const result = await Department.insertMany(departments, { ordered: false });
        console.log(`Successfully added ${result.length} departments!`);
    } catch (error) {
        if (error.code === 11000) {
            console.log("Seed complete (some duplicate departments were skipped).");
        } else {
            console.error("Error seeding departments:", error);
        }
    } 
};
