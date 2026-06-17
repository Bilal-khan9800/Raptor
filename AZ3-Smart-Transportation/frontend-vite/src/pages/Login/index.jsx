import React, {useEffect} from "react";
import {Button, Form, Input} from "antd";
import {EyeInvisibleOutlined, EyeTwoTone, LockOutlined, UserOutlined,} from "@ant-design/icons";
import axios from "../../utils/axios";
import "./Login.css";
import loginImg from "../../assets/images/login.png";
import {useNavigate} from "react-router-dom";

import {toast} from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

const FormItem = Form.Item;

function Login() {
    const navigate = useNavigate();

    const fetchData = async () => {
        try {
            const response = await axios.get(
                `/api/session/isauthenticated`
            );
            if (response.data.isAuthenticated === true) {
                toast.success("Already Logged In");
                navigate("/databaseControl");
            }
        } catch (error) {
            if (error.response && error.response.status === 500) {
                toast.error("Server Error: " + error.response.data);
            }
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const handleSubmit = async (values) => {
        try {
            const response = await axios.post(
                `/api/user/login`,
                {
                    email: values.userName,
                    password: values.password,
                }
            );

            if (response.status === 200) {
                // Directly navigate without toast notification
                navigate("/databaseControl");
            } else {
                toast.error(response.data.error || "Invalid username or password", {
                    position: toast.POSITION.TOP_CENTER,
                    autoClose: 3000,
                    hideProgressBar: true,
                    closeButton: false,
                    className: "toast-error",
                    bodyClassName: "toast-body",
                });
            }
        } catch (error) {
            toast.error("An error occurred. Please try again later.", {
                position: toast.POSITION.TOP_CENTER,
                autoClose: 3000,
                hideProgressBar: true,
                closeButton: false,
                className: "toast-error",
                bodyClassName: "toast-body",
            });
        }
    };

    const [form] = Form.useForm();

    return (
        <div className="login-container">
            <div className="login-header">
                <img src={loginImg} alt="Login" className="login-header-image"/>
            </div>

            <div className="login-form-container">
                <Form form={form} onFinish={handleSubmit} className="login-form">
                    <FormItem
                        name="userName"
                        rules={[{required: true, message: "Please enter your username"}]}
                    >
                        <Input
                            prefix={<UserOutlined style={{color: "#015C92"}}/>}
                            placeholder="Username"
                        />
                    </FormItem>

                    <FormItem
                        name="password"
                        rules={[{required: true, message: "Please enter your Password"}]}
                    >
                        <Input.Password
                            prefix={<LockOutlined style={{color: "#015C92"}}/>}
                            placeholder="Password"
                            iconRender={(visible) =>
                                visible ? <EyeTwoTone/> : <EyeInvisibleOutlined/>
                            }
                        />
                    </FormItem>
                    <FormItem>
                        <Button
                            type="primary"
                            htmlType="submit"
                            className="login-form-button"
                        >
                            Log in
                        </Button>
                    </FormItem>
                </Form>
            </div>

        </div>
    );
}

export default Login;
