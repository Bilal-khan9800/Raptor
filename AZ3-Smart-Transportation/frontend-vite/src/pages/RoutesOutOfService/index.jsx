import React, {useEffect, useState} from 'react'
import ShapePointsMapModal from '../../components/ShapePointsMapModal'
import axios from '../../utils/axios'
import {useNavigate} from 'react-router-dom'
import {Button, Dropdown, Modal, Pagination, Popover, Select, Switch, Table, Tooltip} from 'antd'
import {toast} from 'react-toastify'
import {FaCircle} from 'react-icons/fa'
import 'react-toastify/dist/ReactToastify.css'
import './styles.css'

const {Option} = Select

export default function RoutesOOS() {
    const [routesData, setRoutesData] = useState([])
    const [associatedTrips, setAssociatedTrips] = useState()
    const [routeFares, setRouteFares] = useState()
    const [selectedShapeID, setSelectedShapeID] = useState([])
    const [selectedTripID, setSelectedTripID] = useState(null)
    const [currpage, setCurrentPage] = useState(1)
    const [totpage, setTotalPage] = useState(1)
    const [isModalVisible, setIsModalVisible] = useState(false)
    const [isMapModalVisible, setIsMapModalVisible] = useState(false)
    const [isFaresModalVisible, setIsFareModalVisible] = useState(false)
    const [agencyNames, setAgencyNames] = useState([])
    const [selectedAgencies, setSelectedAgencies] = useState([])
    const [isAgencyFilterActive, setIsAgencyFilterActive] = useState(false)
    const [isGraphProcessRunning, setIsGraphProcessRunning] = useState(false)
    const [isAnyProcessRunning, setIsAnyProcessRunning] = useState(false)

    const navigate = useNavigate()

    const truncateText = (text, maxWords = 20) => {
        if (!text) return ''
        const words = text.split(' ')
        if (words.length > maxWords) {
            return words.slice(0, maxWords).join(' ') + '...'
        }
        return text
    }

    const handlePageChange = page => {
        setCurrentPage(page)
    }

    const handleShowMap = record => {
        setSelectedShapeID(record?.shapeId)
        setSelectedTripID(record?.id)
        setIsMapModalVisible(true)
    }

    const CheckLogin = async () => {
        try {
            const response = await axios.get(`/api/session/isauthenticated`);
            if (response.status === 200) {
                const alreadyLoggedIn = response.data.isAuthenticated;
                if (!alreadyLoggedIn) {
                    toast.error("You are not logged in");
                    navigate("/");
                }
            }
        } catch (error) {
            if (error.response?.status === 422 || error.response?.status === 403) {
                navigate("/");
            }
        }
    };

    const GetPagination = async () => {
        try {
            const response = await axios.get(
                `/api/route/pagecount`,
                {
                    params: {
                        agencyIds: isAgencyFilterActive
                            ? selectedAgencies.join(',')
                            : undefined,
                        listOutOfServiceRoutes: true
                    }
                }
            )
            setTotalPage(response.data.routesCount)
        } catch (error) {
            if (error.response && error.response.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else {
                toast.error('Error fetching Page Count')
            }
        }
    }

    const fetchData = async () => {
        try {
            const response = await axios.get(
                `/api/route`,
                {
                    params: {
                        pageNumber: currpage,
                        agencyIds: isAgencyFilterActive
                            ? selectedAgencies.join(',')
                            : undefined,
                        listOutOfServiceRoutes: true
                    }
                }
            )
            setRoutesData(response.data.routes)
        } catch (error) {
            setRoutesData([])
            // Use setTimeout to ensure toast displays immediately
            setTimeout(() => {
                if (
                    error.response &&
                    error.response.status === 403 &&
                    error.response.data.message === 'Access denied'
                ) {
                    toast.error('Access denied')
                } else if (
                    error.response &&
                    error.response.status === 404 &&
                    error.response.data.message === 'No Route Found'
                ) {
                    toast.error('No disabled route found')
                } else if (error.response && error.response.status === 500) {
                    toast.error('Server Error: ' + error.response.data)
                } else {
                    toast.error('Failed to fetch data')
                }
            }, 0);
        }
    }

    useEffect(() => {
        const loadData = async () => {
            await GetPagination();
            await fetchData();
        };
        loadData();
    }, [currpage, isAgencyFilterActive]);

    useEffect(() => {
        CheckLogin();
        const fetchAgencyNames = async () => {
            try {
                const response = await axios.get(
                    `/api/agency/meta/list`
                )
                setAgencyNames(response.data.agencyNames || [])
            } catch (error) {
                toast.error('Failed to fetch agency names')
            }
        }
        fetchAgencyNames()
    }, [])

    useEffect(() => {
        const checkProcesses = () => {
            const is511Running = localStorage.getItem('isProcessRunning') === 'true';
            const isGraphSyncRunning = localStorage.getItem('isGraphProcessRunning') === 'true';
            const isBackupRunning = localStorage.getItem('isBackupProcessRunning') === 'true';
            const isRestoreRunning = localStorage.getItem('isRestoreProcessRunning') === 'true';
            setIsAnyProcessRunning(is511Running || isGraphSyncRunning || isBackupRunning || isRestoreRunning);
        };
        checkProcesses();
        window.addEventListener('storage', checkProcesses);
        return () => window.removeEventListener('storage', checkProcesses);
    }, []);

    const handleViewTrips = record => {
        navigate('/tripsTable', {
            state: {
                agencyId: record.routeAccount.agencyAccountId ?? record.routeAccount.patronAccountId,
                agencyLogo: record.routeAccount.agencyAccount.agencyLogo,
                routeId: record.id,
                agencyRouteId: record.routeId,
                routeName: record.routeLongName
            }
        })
    }

    const handleViewFares = async record => {
        try {
            let response
            response = await axios.get(
                `/api/fare/route`,
                {
                    params: {
                        routeId: record?.id
                    }
                }
            )
            setRouteFares(response.data.fareRules)
            setIsFareModalVisible(true)
        } catch (error) {
            if (
                error.response &&
                error.response.status === 403 &&
                error.response.data === 'Access denied'
            ) {
                toast.error('Access denied')
            } else if (error.response && error.response.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else if (error.response && error.response.status === 404) {
                toast.warning('No fare rules found for this route.')
            } else {
                toast.error('Failed to fetch data')
            }
        }
    }

    const handleToggleService = async (record) => {
        try {
            const response = await axios.patch(
                `/api/route/${record.id}`
            );
            if (response.status === 200) {
                toast.success("Service status updated");

                // Check if this was the last item on the current page
                const isLastItemOnPage = routesData.length === 1 && currpage > 1;

                // Update pagination first
                await GetPagination();

                // If it was the last item, go to previous page
                if (isLastItemOnPage) {
                    const newPage = currpage - 1;
                    setCurrentPage(newPage);

                    // Fetch data for the previous page
                    await fetchData(newPage);
                } else {
                    // Normal refetch for current page
                    await fetchData(currpage);
                }

                setRoutesData(prev =>
                    prev.map(r =>
                        r.id === record.id
                            ? {...r, isOutOfService: !r.isOutOfService}
                            : r
                    )
                );
            }
        } catch (error) {
            toast.error("Error toggling service: " + (error.message || error));
        }
    };

    const columns = [
        {
            title: 'AZ3 Route ID',
            dataIndex: 'id',
            key: 'id'
        },
        {
            title: 'Agency Route ID',
            dataIndex: 'routeId',
            key: 'routeId'
        },
        {
            title: 'Agency Account ID',
            dataIndex: 'accountId',
            key: 'accountId',
            render: (id, record) => {
                const isAgencyAccount = record.routeAccount?.agencyAccountId
                const circleColor = isAgencyAccount ? 'red' : 'blue'
                const text = record?.routeAccount?.agencyAccountId
                    ? record.routeAccount?.agencyAccountId
                    : record?.routeAccount?.patronAccountId

                return (
                    <span className='flex items-center justify-center'>
                        <FaCircle color={circleColor} size={4} style={{marginRight: 5}}/>
                        {text}
                    </span>
                )
            }
        },
        {
            title: 'Route Long Name',
            dataIndex: 'routeLongName',
            key: 'routeLongName'
        },
        {
            title: 'Route Short Name',
            dataIndex: 'routeShortName',
            key: 'routeShortName'
        },
        {
            title: 'Description',
            dataIndex: 'routeDescription',
            key: 'routeDescription',
            render: text => <Tooltip title={text}>{truncateText(text, 10)}</Tooltip>
        },
        {
            title: 'Color',
            dataIndex: 'routeColor',
            key: 'routeColor',
            render: color => (
                <Tooltip title={`#` + color}>
                    <div
                        style={{
                            width: '40px',
                            cursor: 'pointer',
                            height: '20px',
                            backgroundColor: `#${color}`,
                            border: '1px solid #ccc',
                            borderRadius: '4px',
                            display: 'inline-block'
                        }}
                    ></div>
                </Tooltip>
            )
        },
        {
            title: 'Route Type',
            dataIndex: 'routeType',
            key: 'routeType'
        },
        {
            title: 'Category',
            dataIndex: 'category',
            key: 'category',
            render: text =>
                text ? text : <span style={{color: 'gray'}}>none</span>
        },
        {
            title: 'Sub-Category',
            dataIndex: 'subCategory',
            key: 'subCategory',
            render: text =>
                text ? text : <span style={{color: 'gray'}}>none</span>
        },
        {
            title: 'Running Way',
            dataIndex: 'runningWay',
            key: 'runningWay',
            render: text =>
                text ? text : <span style={{color: 'gray'}}>none</span>
        },
        {
            title: 'Action',
            key: 'action',
            render: (text, record) => (
                <>
                    <Dropdown
                        menu={{
                            items: [
                                {
                                    key: 'viewTrips',
                                    label: 'View Trips',
                                    onClick: () => handleViewTrips(record)
                                },
                                {type: 'divider'},
                                {
                                    key: 'toggleService',
                                    disabled: isAnyProcessRunning,
                                    onClick: () => handleToggleService(record),
                                    label: (
                                        <div style={{display: 'flex', alignItems: 'center'}}>
                                            <Switch size="small" checked={!record.isOutOfService}
                                                    disabled={isAnyProcessRunning} style={{marginRight: 8}}/>
                                            <span>{record.isOutOfService ? 'Out of Service' : 'In Service'}</span>
                                        </div>
                                    )
                                }
                            ]
                        }}
                    >
                        <Button>Actions</Button>
                    </Dropdown>
                </>
            )
        }
    ]

    const handleCloseModal = () => {
        setIsModalVisible(false)
        setAssociatedTrips([])
    }

    const handleCloseFaresModal = () => {
        setIsFareModalVisible(false)
        setRouteFares([])
    }

    const tripsColumn = [
        {
            title: 'ID',
            dataIndex: 'id',
            key: 'id'
        },
        {
            title: 'Trip ID',
            dataIndex: 'tripId',
            key: 'tripId'
        },
        {
            title: 'Trip Name',
            dataIndex: 'tripName',
            key: 'tripName',
            render: text =>
                text ? text : <span style={{color: 'gray'}}>none</span>
        },
        {
            title: 'Departure Time',
            dataIndex: 'departureTime',
            key: 'departureTime',
            render: text =>
                text ? text : <span style={{color: 'gray'}}>none</span>
        },
        {
            title: 'Status',
            dataIndex: 'status',
            key: 'status'
        },
        {
            title: 'Head Sign',
            dataIndex: 'headSign',
            key: 'headSign'
        },
        {
            title: 'Direction',
            dataIndex: 'direction',
            key: 'direction'
        },
        {
            title: 'Origin Node ID',
            dataIndex: 'originNodeId',
            key: 'originNodeId',
            render: text =>
                text ? text : <span style={{color: 'gray'}}>none</span>
        },
        {
            title: 'Detination Node ID',
            dataIndex: 'destinationNodeId',
            key: 'destinationNodeId',
            render: text =>
                text ? text : <span style={{color: 'gray'}}>none</span>
        },
        {
            title: 'Actions',
            key: 'actions',
            render: (_, record) => (
                <Tooltip title='View Map'>
                    <Button
                        className='view-map-btn'
                        onClick={() => handleShowMap(record)}
                    >
                        View Trip Shape
                    </Button>
                </Tooltip>
            )
        }
    ]

    const fareColumns = [
        {
            title: 'Fare Rule ID',
            dataIndex: 'fareRuleId',
            key: 'fareRuleId'
        },
        {
            title: 'Origin Zone ID',
            dataIndex: 'originZoneId',
            key: 'originZoneId',
            render: text => text || <span style={{color: 'gray'}}>none</span>
        },
        {
            title: 'Destination Zone ID',
            dataIndex: 'destinationZoneId',
            key: 'destinationZoneId',
            render: text => text || <span style={{color: 'gray'}}>none</span>
        },
        {
            title: 'Price',
            dataIndex: ['fareAttribute', 'price'],
            key: 'price',
            render: (price, record) => {
                const curr = record.fareAttribute?.currencyType || 'N/A'
                const categories = record.fareAttribute?.fareCategories || []

                if (categories.length > 0) {
                    const categoryColumns = [
                        {
                            title: 'Rider Category',
                            dataIndex: 'riderCategoryDescription',
                            key: 'riderCategoryDescription'
                        },
                        {
                            title: 'Price',
                            dataIndex: 'price',
                            key: 'price',
                            render: value => `${value}`
                        },
                        {
                            title: 'Currency',
                            key: 'categoryCurrency',
                            render: () => curr
                        }
                    ]

                    return (
                        <Popover
                            content={
                                <Table
                                    dataSource={categories}
                                    columns={categoryColumns}
                                    pagination={false}
                                    rowKey='fareCategoryId'
                                    size='small'
                                />
                            }
                            title='Fare Categories'
                        >
                            <span
                                style={{
                                    color: 'blue',
                                    textDecoration: 'underline',
                                    cursor: 'pointer'
                                }}
                            >
                                {price}
                            </span>
                        </Popover>
                    )
                } else {
                    return <span style={{color: 'black'}}>{price}</span>
                }
            }
        },
        {
            title: 'Currency Type',
            dataIndex: ['fareAttribute', 'currencyType'],
            key: 'currencyType'
        },
        {
            title: 'Payment Method',
            dataIndex: ['fareAttribute', 'paymentMethod'],
            key: 'paymentMethod'
        },
        {
            title: 'Transfers Allowed',
            dataIndex: ['fareAttribute', 'transfersAllowed'],
            key: 'transfersAllowed'
        },
        {
            title: 'Transfer Duration (minutes)',
            dataIndex: ['fareAttribute', 'transferDuration'],
            key: 'transferDuration',
            render: text =>
                text ? (
                    Math.floor(text / 60)
                ) : (
                    <span style={{color: 'gray'}}>not specified</span>
                )
        }
    ]

    return (
        <>


            <div className='mt-2 p-5 pt-0 flex flex-col gap-4'>
                <Table
                    columns={columns}
                    pagination={false}
                    scroll={{
                        x: 1600,
                        y: 350
                    }}
                    rowClassName={(record, index) =>
                        index % 2 === 0 ? 'row-even' : 'row-odd'
                    }
                    dataSource={routesData}
                />
            </div>

            <div className='pagination-container'>
                <Pagination
                    current={currpage}
                    total={totpage}
                    showQuickJumper
                    showSizeChanger={false}
                    onChange={handlePageChange}
                />
            </div>

            <Modal
                title='Associated Trips'
                visible={isModalVisible}
                onCancel={handleCloseModal}
                footer={null}
                width={800}
            >
                <Table
                    columns={tripsColumn}
                    dataSource={associatedTrips}
                    rowKey='id'
                    pagination={true}
                    bordered
                    scroll={{
                        x: 1600,
                        y: 430
                    }}
                />
            </Modal>

            <Modal
                title='Associated Fare Rules'
                visible={isFaresModalVisible}
                onCancel={handleCloseFaresModal}
                footer={null}
                width={800}
            >
                <Table
                    columns={fareColumns}
                    dataSource={routeFares}
                    rowKey='id'
                    pagination={true}
                    bordered
                    scroll={{
                        x: 1600,
                        y: 430
                    }}
                />
            </Modal>

            <ShapePointsMapModal
                isVisible={isMapModalVisible}
                onClose={() => setIsMapModalVisible(false)}
                shapeId={selectedShapeID}
                tripId={selectedTripID}
            />
        </>
    )
}