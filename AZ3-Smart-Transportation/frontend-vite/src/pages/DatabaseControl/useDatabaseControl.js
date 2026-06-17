import {useCallback, useEffect, useState} from 'react'
import {toast} from 'react-toastify'
import axios from '../../utils/axios'
import io from 'socket.io-client'

export const useDatabaseControl = () => {
    // Process states
    const [isProcessRunning, setIsProcessRunning] = useState(false)
    const [isGraphProcessRunning, setIsGraphProcessRunning] = useState(false)
    const [isBackupProcessRunning, setIsBackupProcessRunning] = useState(false)
    const [isRestoreProcessRunning, setIsRestoreProcessRunning] = useState(false)

    // Agency states
    const [agencies, setAgencies] = useState([])
    const [selectedAgencies, setSelectedAgencies] = useState([])

    // Configuration states
    const [transferWaitTime, setTransferWaitTime] = useState(0)
    const [hubNodeDistance, setHubNodeDistance] = useState(0)

    // Socket connection
    const [socket, setSocket] = useState(null)

    // Initialize socket connection
    useEffect(() => {
        const newSocket = io(import.meta.env.VITE_PUBLIC_URL, {
            withCredentials: true,
            transports: ['websocket', 'polling'],
        })

        setSocket(newSocket)

        // Socket event listeners
        newSocket.on('connect', () => {
            console.log('Socket connected')
        })

        newSocket.on('511Process', (data) => {
            console.log('511 Process update:', data)
            setIsProcessRunning(data.running || false)
        })

        newSocket.on('graphSyncProcess', (data) => {
            console.log('Graph Sync Process update:', data)
            setIsGraphProcessRunning(data.running || false)
        })

        newSocket.on('backupProcess', (data) => {
            console.log('Backup Process update:', data)
            setIsBackupProcessRunning(data.running || false)
        })

        newSocket.on('disconnect', () => {
            console.log('Socket disconnected')
        })

        return () => {
            newSocket.close()
        }
    }, [])

    // Fetch agencies
    const fetchAgencies = useCallback(async () => {
        try {
            const response = await axios.get(
                `/api/agencyAccount/list`
            )
            if (response.status === 200) {
                setAgencies(response.data.data || [])
            }
        } catch (error) {
            console.error('Failed to fetch agencies:', error)
            toast.error('Failed to load agencies')
        }
    }, [])

    // Fetch global configuration
    const fetchGlobalConfig = useCallback(async () => {
        try {
            const response = await axios.get(
                `/api/dbsummary/globalConfig`
            )
            if (response.status === 200 && response.data.data) {
                setTransferWaitTime(response.data.data.transferWaitTime || 0)
                setHubNodeDistance(response.data.data.hubNodeDistance || 0)
            }
        } catch (error) {
            console.error('Failed to fetch global config:', error)
        }
    }, [])

    // Update global configuration
    const updateGlobalConfig = useCallback(async (config) => {
        try {
            const response = await axios.put(
                `/api/dbsummary/globalConfig`,
                config
            )
            if (response.status === 200) {
                toast.success('Configuration updated successfully')
                return true
            }
        } catch (error) {
            console.error('Failed to update global config:', error)
            toast.error('Failed to update configuration')
            return false
        }
    }, [])

    // Trigger 511 process
    const trigger511Process = useCallback(async () => {
        if (selectedAgencies.length === 0) {
            toast.warning('Please select at least one agency')
            return
        }

        try {
            socket?.emit('511Process', {
                agencies: selectedAgencies,
            })
            toast.info('511 Process initiated')
        } catch (error) {
            console.error('Failed to trigger 511 process:', error)
            toast.error('Failed to start 511 process')
        }
    }, [selectedAgencies, socket])

    // Trigger graph sync process
    const triggerGraphSyncProcess = useCallback(async () => {
        try {
            socket?.emit('graphSyncProcess', {})
            toast.info('Graph Sync Process initiated')
        } catch (error) {
            console.error('Failed to trigger graph sync:', error)
            toast.error('Failed to start graph sync process')
        }
    }, [socket])

    // Trigger backup process
    const triggerBackupProcess = useCallback(async () => {
        try {
            socket?.emit('backupProcess', {})
            toast.info('Backup Process initiated')
        } catch (error) {
            console.error('Failed to trigger backup:', error)
            toast.error('Failed to start backup process')
        }
    }, [socket])

    // Initialize data on mount
    useEffect(() => {
        fetchAgencies()
        fetchGlobalConfig()
    }, [fetchAgencies, fetchGlobalConfig])

    return {
        // States
        isProcessRunning,
        isGraphProcessRunning,
        isBackupProcessRunning,
        isRestoreProcessRunning,
        agencies,
        selectedAgencies,
        setSelectedAgencies,
        transferWaitTime,
        setTransferWaitTime,
        hubNodeDistance,
        setHubNodeDistance,

        // Actions
        trigger511Process,
        triggerGraphSyncProcess,
        triggerBackupProcess,
        updateGlobalConfig,
        fetchAgencies,
        fetchGlobalConfig,
    }
}

