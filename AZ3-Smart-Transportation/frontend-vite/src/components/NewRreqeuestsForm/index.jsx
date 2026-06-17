import React, {useEffect, useState} from "react";
import {Button, Col, DatePicker, Form, Input, Row, Select, Switch,} from "antd";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import "./styles.css";
import {EnvironmentOutlined, LoadingOutlined} from "@ant-design/icons";
import {convertForUrl} from "../../utils/convertForUrl";
import {getLocationOnTextSearch} from "../../utils/getLocationOnTextSearch";
import NearByNodesDisplay from "../NearByNodesDisplay";
import {RxMagnifyingGlass} from "react-icons/rx";

const {Option} = Select;
const layout = {
    labelCol: {
        span: 24,
    },
    wrapperCol: {
        span: 24,
    },
};

const tailLayout = {
    wrapperCol: {
        span: 24,
    },
};

const NewRequestForm = ({
                            handleFindDriverTrips,
                            loading,
                            selectedTrip,
                            searchLogFilesInput,
                        }) => {
    const {Search} = Input;
    const [form] = Form.useForm();

    const [originSearchResults, setOriginSearchResults] = useState([]);
    const [destinationSearchResults, setDestinationSearchResults] = useState([]);
    const [originLoading, setOriginLoading] = useState(false);
    const [destinationLoading, setDestinationLoading] = useState(false);
    const [origin, setOrigin] = useState("");
    const [mapModalVisible, setMapModalVisible] = useState(false);
    const [, setMapContext] = useState(null);
    const [UserdepartureTime, setUserDepartureTime] = useState("");
    const [destination, setDestination] = useState("");
    const [mapSelectTarget, setMapSelectTarget] = useState(null);
    const [isOriginFromMap, setIsOriginFromMap] = useState(false);
    const [isDestinationFromMap, setIsDestinationFromMap] = useState(false);
    const [initialMapCoordinates] = useState(null);
    const [selectedOrigin, setSelectedOrigin] = useState({
        primary: null,
        auxiliary: null,
    });
    const [selectedDestination, setSelectedDestination] = useState({
        primary: null,
        auxiliary: null,
    });
    const [searchBasis, setSearchBasis] = useState(0);

    const originSuffix = (
        <div style={{display: "flex", alignItems: "center", gap: 8}}>
            {originLoading && (
                <LoadingOutlined style={{fontSize: 16, color: "#1677ff"}} spin/>
            )}
            <EnvironmentOutlined
                style={{fontSize: 18, color: "#1677ff", cursor: "pointer"}}
                onClick={() => {
                    setMapContext("origin");
                    setMapSelectTarget("origin");
                    setMapModalVisible(true);
                }}
            />
        </div>
    );

    dayjs.extend(utc);
    dayjs.extend(timezone);

    const destinationSuffix = (
        <div style={{display: "flex", alignItems: "center", gap: 8}}>
            {destinationLoading && (
                <LoadingOutlined style={{fontSize: 16, color: "#1677ff"}} spin/>
            )}
            <EnvironmentOutlined
                style={{fontSize: 18, color: "#1677ff", cursor: "pointer"}}
                onClick={() => {
                    setMapContext("destination");
                    setMapSelectTarget("destination");
                    setMapModalVisible(true);
                }}
            />
        </div>
    );

    useEffect(() => {
        if (selectedTrip) {
            form.setFieldsValue({
                originAddress: selectedTrip.originAddress,
                destinationAddress: selectedTrip.destinationAddress,
                departureTime: dayjs(selectedTrip.departureTime, "YYYY-MM-DD hh:mm A"),
            });
            setUserDepartureTime(
                dayjs(selectedTrip.departureTime, "YYYY-MM-DD hh:mm A"),
            );
        }
    }, [selectedTrip]);

    const onFinish = async (values) => {
        const timeInString = UserdepartureTime
            ? UserdepartureTime.second(0).format("YYYY-MM-DDTHH:mm:ss")
            : "";

        let queryParams = {};

        const hasMapSelectedNodePair =
            !!selectedOrigin?.primary?.id &&
            !!selectedDestination?.primary?.id &&
            (isOriginFromMap || isDestinationFromMap);

        if (searchBasis === 0 && hasMapSelectedNodePair) {
            queryParams = {
                originAgencyNodeId: String(selectedOrigin.primary.id),
                destinationAgencyNodeId: String(selectedDestination.primary.id),
                departureTime: timeInString,
                requestType: "web",
                searchBasis: 1,
            };
        } else if (searchBasis === 0) {
            const originLongitude = Number(
                selectedOrigin.primary
                    ? selectedOrigin.primary.long
                    : selectedOrigin.long,
            );
            const originLatitude = Number(
                selectedOrigin.primary
                    ? selectedOrigin.primary.lat
                    : selectedOrigin.lat,
            );
            const destinationLongitude = Number(
                selectedDestination.primary
                    ? selectedDestination.primary.long
                    : selectedDestination.long,
            );
            const destinationLatitude = Number(
                selectedDestination.primary
                    ? selectedDestination.primary.lat
                    : selectedDestination.lat,
            );

            queryParams = {
                originLongitude: Number.isFinite(originLongitude)
                    ? originLongitude
                    : null,
                originLatitude: Number.isFinite(originLatitude) ? originLatitude : null,

                originAuxiliaryLongitude: selectedOrigin.auxiliary
                    ? selectedOrigin.auxiliary.long
                    : null,
                originAuxiliaryLatitude: selectedOrigin.auxiliary
                    ? selectedOrigin.auxiliary.lat
                    : null,

                destinationLongitude: Number.isFinite(destinationLongitude)
                    ? destinationLongitude
                    : null,
                destinationLatitude: Number.isFinite(destinationLatitude)
                    ? destinationLatitude
                    : null,

                destinationAuxiliaryLongitude: selectedDestination.auxiliary
                    ? selectedDestination.auxiliary.long
                    : null,
                destinationAuxiliaryLatitude: selectedDestination.auxiliary
                    ? selectedDestination.auxiliary.lat
                    : null,

                departureTime: timeInString,
                requestType: "web",
                riderOriginAddress: selectedOrigin.primary
                    ? selectedOrigin.primary.address
                    : selectedOrigin.displayName || values.originAddress,

                riderAuxiliaryOriginAddress: selectedOrigin.auxiliary
                    ? selectedOrigin.auxiliary.address
                    : null,

                riderDestinationAddress: selectedDestination.primary
                    ? selectedDestination.primary.address
                    : selectedDestination.displayName || values.destinationAddress,

                riderAuxiliaryDestinationAddress: selectedDestination.auxiliary
                    ? selectedDestination.auxiliary.address
                    : null,

                originNodeId: selectedOrigin.primary ? selectedOrigin.primary.id : null,
                originAuxiliaryNodeId: selectedOrigin.auxiliary
                    ? selectedOrigin.auxiliary.id
                    : null,

                destinationNodeId: selectedDestination.primary
                    ? selectedDestination.primary.id
                    : null,
                destinationAuxiliaryNodeId: selectedDestination.auxiliary
                    ? selectedDestination.auxiliary.id
                    : null,
                searchBasis: 0,
            };
        } else {
            queryParams = {
                originAgencyNodeId: values.originAgencyNodeId,
                destinationAgencyNodeId: values.destinationAgencyNodeId,
                departureTime: timeInString,
                requestType: "web",
                searchBasis: 1,
            };
        }

        handleFindDriverTrips({
            queryParams,
            riderOriginAddress:
                queryParams.searchBasis === 0
                    ? selectedOrigin.primary
                        ? selectedOrigin.primary.address
                        : selectedOrigin.displayName || values.originAddress
                    : String(
                        queryParams.originAgencyNodeId || values.originAgencyNodeId || "",
                    ),
            riderDestinationAddress:
                queryParams.searchBasis === 0
                    ? selectedDestination.primary
                        ? selectedDestination.primary.address
                        : selectedDestination.displayName || values.destinationAddress
                    : String(
                        queryParams.destinationAgencyNodeId ||
                        values.destinationAgencyNodeId ||
                        "",
                    ),
        });
    };

    const handleUserDepartureTimeChange = (date) => {
        setUserDepartureTime(date);
    };

    const handleOriginSearch = async (value) => {
        setSelectedOrigin({});
        if (!value) {
            setOriginSearchResults([]);
        }

        setOriginLoading(true);
        let text = value;

        text = convertForUrl(text);

        if (text !== "") {
            getLocationOnTextSearch({
                setLoading: setOriginLoading,
                setData: setOriginSearchResults,
                searchText: text,
            });
        } else {
            setOriginLoading(false);
        }
    };

    const handleDestinationSearch = async (value) => {
        setSelectedDestination({});
        if (!value) {
            setDestinationSearchResults([]);
        }

        setDestinationLoading(true);
        let text = value;

        text = convertForUrl(text);

        if (text !== "") {
            getLocationOnTextSearch({
                setLoading: setDestinationLoading,
                setData: setDestinationSearchResults,
                searchText: text,
            });
        } else {
            setDestinationLoading(false);
        }
    };

    const handleSelectOrigin = (item) => {
        setSelectedOrigin(item);
        setOrigin(item?.displayName);
        setOriginSearchResults([]);
        form.setFieldsValue({originAddress: item?.displayName});
    };

    const handleSelectDestination = (item) => {
        setSelectedDestination(item);
        setDestination(item?.displayName);
        setDestinationSearchResults([]);
        form.setFieldsValue({destinationAddress: item?.displayName});
    };

    const handleLocationSelect = (locationData, field) => {
        if (field === "origin") {
            const primary = locationData.primary;
            const auxiliary = locationData.auxiliary;

            form.setFieldsValue({originAddress: primary.address});
            setOrigin(primary.address);
            setSelectedOrigin({
                primary: {
                    lat: primary.lat,
                    long: primary.lng,
                    agencyNodeName: primary.agencyNodeName,
                    address: primary.address,
                    id: primary.id,
                    agencyNodeId: primary.agencyNodeId,
                    systemParentNodeId: primary.systemParentNodeId,
                },
                auxiliary: {
                    lat: auxiliary.lat,
                    long: auxiliary.lng,
                    agencyNodeName: auxiliary.agencyNodeName,
                    address: auxiliary.address,
                    id: auxiliary.id,
                    agencyNodeId: auxiliary.agencyNodeId,
                    systemParentNodeId: auxiliary.systemParentNodeId,
                },
            });
            setIsOriginFromMap(true);
        } else if (field === "destination") {
            const primary = locationData.primary;
            const auxiliary = locationData.auxiliary;

            form.setFieldsValue({destinationAddress: primary.address});
            setDestination(primary.address);
            setSelectedDestination({
                primary: {
                    lat: primary.lat,
                    long: primary.lng,
                    agencyNodeName: primary.agencyNodeName,
                    address: primary.address,
                    id: primary.id,
                    agencyNodeId: primary.agencyNodeId,
                    systemParentNodeId: primary.systemParentNodeId,
                },
                auxiliary: {
                    lat: auxiliary.lat,
                    long: auxiliary.lng,
                    agencyNodeName: auxiliary.agencyNodeName,
                    address: auxiliary.address,
                    id: auxiliary.id,
                    agencyNodeId: auxiliary.agencyNodeId,
                    systemParentNodeId: auxiliary.systemParentNodeId,
                },
            });
            setIsDestinationFromMap(true);
        }

        setMapModalVisible(false);
    };

    return (
        <div>
            <Form
                {...layout}
                form={form}
                name="control-hooks"
                onFinish={onFinish}
                style={{
                    width: "100%",
                    marginTop: "0",
                }}
                initialValues={{
                    departureTime: dayjs(),
                }}
            >
                {/* 1st Row: Search Basis Toggle and Search Log Files (Right) */}
                <Row
                    gutter={16}
                    justify="space-between"
                    align="middle"
                    style={{marginBottom: "10px", marginTop: "-5px"}}
                >
                    <Col>
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                marginLeft: "25px",
                            }}
                        >
              <span
                  style={{
                      marginRight: "10px",
                      fontWeight: "bold",
                  }}
              >
                Search Basis:{" "}
                  {searchBasis === 0 ? "Address" : "Agency Node ID"}
              </span>
                            <Switch
                                checked={searchBasis === 1}
                                onChange={(checked) =>
                                    setSearchBasis(checked ? 1 : 0)
                                }
                            />
                        </div>
                    </Col>
                    <Col>{searchLogFilesInput && <div>{searchLogFilesInput}</div>}</Col>
                </Row>

                {/* 2nd Row: Origin, Destination, Time, Depth, Patron */}
                <Row gutter={16}>
                    {searchBasis === 0 ? (
                        <>
                            <Col span={8}>
                                <Form.Item
                                    name="originAddress"
                                    label="Origin Address"
                                    style={{marginBottom: 4}}
                                    rules={[
                                        {
                                            required: true,
                                            message: "Please select origin address",
                                            validator: async (_, value) => {
                                                if (!value) {
                                                    setOriginSearchResults([]);
                                                    setSelectedOrigin({});
                                                    return Promise.reject(
                                                        "Please enter an origin address",
                                                    );
                                                }

                                                const hasValidCoords =
                                                    selectedOrigin &&
                                                    (selectedOrigin.primary
                                                        ? selectedOrigin.primary.lat &&
                                                        selectedOrigin.primary.long
                                                        : selectedOrigin.lat && selectedOrigin.long);

                                                if (value && !hasValidCoords) {
                                                    return Promise.reject(
                                                        "Select a valid origin address from the dropdown results or map",
                                                    );
                                                }

                                                if (value && hasValidCoords) {
                                                    return Promise.resolve();
                                                }

                                                return Promise.reject(
                                                    "Select a valid origin address from the list",
                                                );
                                            },
                                        },
                                    ]}
                                >
                                    <div style={{display: "flex", gap: "0"}}>
                                        <Input
                                            className="custom-dark-border"
                                            id="originSearch"
                                            placeholder="Enter origin address"
                                            value={origin}
                                            onChange={(e) => {
                                                setIsOriginFromMap(false);
                                                setOrigin(e.target.value);
                                            }}
                                            onPressEnter={() => handleOriginSearch(origin)}
                                            suffix={originSuffix}
                                            style={{
                                                width: "100%",
                                                height: "40px",
                                                padding: "8px 12px",
                                                borderRadius: "8px 0 0 8px",
                                                border: "1px solid #000000",
                                                fontSize: "15px",
                                                outline: "none",
                                                boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05)",
                                                backgroundColor: "#ffffff",
                                            }}
                                        />
                                        <Button
                                            type="primary"
                                            onClick={() => handleOriginSearch(origin)}
                                            disabled={isOriginFromMap}
                                            style={{
                                                borderRadius: "0 8px 8px 0",
                                                height: "40px",
                                                padding: "0 18px",
                                                backgroundColor: "#1677ff",
                                                borderColor: "#1677ff",
                                                color: "white",
                                                fontWeight: "500",
                                                fontSize: "15px",
                                                cursor: "pointer",
                                                transition: "all 0.3s ease",
                                            }}
                                        >
                                            <RxMagnifyingGlass size={20} color="white"/>
                                        </Button>
                                    </div>
                                </Form.Item>

                                {originSearchResults.length > 0 && (
                                    <div
                                        className="search-results"
                                        style={{
                                            position: "absolute",
                                            zIndex: 1,
                                            width: "300px",
                                            maxHeight: "400px",
                                            overflowY: "auto",
                                            top: "70px",
                                            left: "10px",
                                            backgroundColor: "rgba(255, 255, 255, 0.8)",
                                            padding: "10px",
                                            boxShadow: "0px 4px 8px rgba(0, 0, 0, 0.1)",
                                        }}
                                    >
                                        {originSearchResults.map((item) => (
                                            <div
                                                key={item.displayName}
                                                onClick={() => handleSelectOrigin(item)}
                                                style={{
                                                    cursor: "pointer",
                                                    marginBottom: "5px",
                                                    transition: "box-shadow 0.3s ease",
                                                    boxShadow: "none",
                                                }}
                                                onMouseEnter={(e) => {
                                                    e.currentTarget.style.boxShadow =
                                                        "0 0 5px 2px rgba(0, 35, 255, 0.8)";
                                                }}
                                                onMouseLeave={(e) => {
                                                    e.currentTarget.style.boxShadow = "none";
                                                }}
                                            >
                                                {item.displayName}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Col>
                            <Col span={8}>
                                <Form.Item
                                    name="destinationAddress"
                                    label="Destination Address"
                                    rules={[
                                        {
                                            required: true,
                                            message: "Please select destination address",
                                            validator: async (_, value) => {
                                                if (!value) {
                                                    setDestinationSearchResults([]);
                                                    setSelectedDestination({});
                                                    return Promise.reject(
                                                        "Please enter a destination address",
                                                    );
                                                }

                                                const hasValidCoords =
                                                    selectedDestination &&
                                                    (selectedDestination.primary
                                                        ? selectedDestination.primary.lat &&
                                                        selectedDestination.primary.long
                                                        : selectedDestination.lat &&
                                                        selectedDestination.long);

                                                if (value && !hasValidCoords) {
                                                    return Promise.reject(
                                                        "Select a valid destination address from the dropdown results or map",
                                                    );
                                                }

                                                if (value && hasValidCoords) {
                                                    return Promise.resolve();
                                                }

                                                return Promise.reject(
                                                    "Select a valid destination address from the list",
                                                );
                                            },
                                        },
                                    ]}
                                >
                                    <div style={{display: "flex", gap: "0"}}>
                                        <Input
                                            className="custom-dark-border"
                                            id="destinationSearch"
                                            placeholder="Enter destination address"
                                            value={destination}
                                            onChange={(e) => {
                                                setIsDestinationFromMap(false);
                                                setDestination(e.target.value);
                                            }}
                                            onPressEnter={() => handleDestinationSearch(destination)}
                                            suffix={destinationSuffix}
                                            style={{
                                                width: "100%",
                                                height: "40px",
                                                padding: "8px 12px",
                                                borderRadius: "8px 0 0 8px",
                                                border: "1px solid #000000",
                                                fontSize: "15px",
                                                outline: "none",
                                                boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05)",
                                                backgroundColor: "#ffffff",
                                            }}
                                        />
                                        <Button
                                            type="primary"
                                            onClick={() => handleDestinationSearch(destination)}
                                            disabled={isDestinationFromMap}
                                            style={{
                                                borderRadius: "0 8px 8px 0",
                                                height: "40px",
                                                padding: "0 18px",
                                                backgroundColor: "#1677ff",
                                                borderColor: "#1677ff",
                                                color: "white",
                                                fontWeight: "500",
                                                fontSize: "15px",
                                                cursor: "pointer",
                                                transition: "all 0.3s ease",
                                            }}
                                        >
                                            <RxMagnifyingGlass size={20} color="white"/>
                                        </Button>
                                    </div>
                                </Form.Item>

                                {destinationSearchResults.length > 0 && (
                                    <div
                                        className="search-results"
                                        style={{
                                            position: "absolute",
                                            zIndex: 1,
                                            width: "300px",
                                            maxHeight: "400px",
                                            overflowY: "auto",
                                            top: "70px",
                                            left: "10px",
                                            backgroundColor: "rgba(255, 255, 255, 0.8)",
                                            padding: "10px",
                                            boxShadow: "0px 4px 8px rgba(0, 0, 0, 0.1)",
                                        }}
                                    >
                                        {destinationSearchResults.map((item) => (
                                            <div
                                                key={item.displayName}
                                                onClick={() => handleSelectDestination(item)}
                                                style={{
                                                    cursor: "pointer",
                                                    marginBottom: "5px",
                                                    transition: "box-shadow 0.3s ease",
                                                    boxShadow: "none",
                                                }}
                                                onMouseEnter={(e) => {
                                                    e.currentTarget.style.boxShadow =
                                                        "0 0 5px 2px rgba(0, 35, 255, 0.8)";
                                                }}
                                                onMouseLeave={(e) => {
                                                    e.currentTarget.style.boxShadow = "none";
                                                }}
                                            >
                                                {item.displayName}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Col>
                        </>
                    ) : (
                        <>
                            <Col span={8}>
                                <Form.Item
                                    label="Origin Agency Node ID"
                                    name="originAgencyNodeId"
                                    rules={[
                                        {
                                            required: true,
                                            message: "Please enter origin agency node id!",
                                        },
                                    ]}
                                >
                                    <Input
                                        className="custom-dark-border"
                                        placeholder="Origin Agency Node ID"
                                        style={{
                                            height: "40px",
                                            fontSize: "15px",
                                            backgroundColor: "white",
                                        }}
                                    />
                                </Form.Item>
                            </Col>
                            <Col span={8}>
                                <Form.Item
                                    label="Destination Agency Node ID"
                                    name="destinationAgencyNodeId"
                                    rules={[
                                        {
                                            required: true,
                                            message: "Please enter destination agency node id!",
                                        },
                                    ]}
                                >
                                    <Input
                                        className="custom-dark-border"
                                        placeholder="Destination Agency Node ID"
                                        style={{
                                            height: "40px",
                                            fontSize: "15px",
                                            backgroundColor: "white",
                                        }}
                                    />
                                </Form.Item>
                            </Col>
                        </>
                    )}
                    <Col span={4}>
                        <Form.Item
                            name="departureTime"
                            label="Departure Time"
                            rules={[
                                {
                                    required: true,
                                    message: "Please select a departure time",
                                },
                            ]}
                        >
                            <DatePicker
                                className="custom-dark-border"
                                size="large"
                                showTime
                                style={{width: "100%"}}
                                value={UserdepartureTime}
                                placeholder="Departure Time"
                                onChange={handleUserDepartureTimeChange}
                                format="YYYY-MM-DD HH:mm"
                            />
                        </Form.Item>
                    </Col>
                </Row>
                <Form.Item {...tailLayout}>
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "flex-start",
                            marginTop: "4px",
                        }}
                    >
                        <Button
                            type="primary"
                            htmlType="submit"
                            style={{height: "40px", width: "200px", fontSize: "16px"}}
                            loading={loading}
                        >
                            Find Trips
                        </Button>
                    </div>
                </Form.Item>
            </Form>

            <NearByNodesDisplay
                key={mapSelectTarget}
                visible={mapModalVisible}
                onClose={() => setMapModalVisible(false)}
                onSelectLocation={handleLocationSelect}
                selectTarget={mapSelectTarget}
                initialCoordinates={
                    mapSelectTarget === "origin" && selectedOrigin.primary
                        ? [selectedOrigin.primary.long, selectedOrigin.primary.lat]
                        : mapSelectTarget === "destination" && selectedDestination.primary
                            ? [
                                selectedDestination.primary.long,
                                selectedDestination.primary.lat,
                            ]
                            : null
                }
            />
        </div>
    );
};

export default NewRequestForm;
