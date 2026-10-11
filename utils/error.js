import { styleText } from "node:util";
export const printErrorLog = (atThe, inThe, errorMsg) => {
    console.log((styleText("red", `${atThe} failed at ${inThe} with error: \n ${errorMsg}`)));
}
