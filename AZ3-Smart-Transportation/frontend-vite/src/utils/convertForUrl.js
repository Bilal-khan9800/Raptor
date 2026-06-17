export const convertForUrl = (text) => {
    text = text.replace(/ /g, '%20')
    return text
}

