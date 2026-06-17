import axios from './axios'

export const getLocationOnTextSearch = ({
                                            setLoading,
                                            setData,
                                            searchText
                                        }) => {
    const axiosWithoutConfig = axios.create({
        withCredentials: false
    })

    axiosWithoutConfig
        .get(
            `https://maps.googleapis.com/maps/api/geocode/json?address=${new URLSearchParams(
                searchText
            ).toString()}&key=${import.meta.env.VITE_GOOGLE_API_KEY}`
        )
        .then((response) => {
            if (response.data) {
                let toSet = []
                response.data.results.forEach((element) => {
                    toSet.push({
                        displayName: element.formatted_address,
                        lat: element.geometry.location.lat,
                        long: element.geometry.location.lng
                    })
                })
                setData(toSet)
            }
            setLoading(false)
        })
        .catch((error) => {
            setLoading(false)
        })
}

