export const send_error = (res, status, err, message) => {
    console.log(err);
    return res.status(status).send(
        {error: err, message: message, status: "Fail"}
    )
}
export const send_data = (res, status, data, message) => {
    
    return res.status(status).send(
        {data: data, message: message, status: "Success"}
    )
}