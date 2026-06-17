import React, {useEffect, useState} from "react";
import {useNavigate} from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import axios from "../../utils/axios";
import "./styles.css";

const Documentation = () => {
    const navigate = useNavigate();
    const [readmeContent, setReadmeContent] = useState("");
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        axios
            .get("/api/documentation/content")
            .then((res) => {
                setReadmeContent(res.data.content);
                setLoading(false);
            })
            .catch((err) => {
                if (err.response?.status === 403) {
                    navigate("/");
                } else {
                    navigate("/");
                }
            });
    }, []);

    useEffect(() => {
        if (loading || !readmeContent) return;

        // Fallback: If no intersection observer support, or if it fails, content is default visible via CSS.
        // We only add the hidden class if we are ready to animate.

        const observerOptions = {
            root: null,
            rootMargin: "0px",
            threshold: 0.1,
        };

        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("visible");
                    entry.target.classList.remove("animate-hidden");
                    observer.unobserve(entry.target);
                }
            });
        }, observerOptions);

        // Wait for markdown to render
        setTimeout(() => {
            const elements = document.querySelectorAll(
                ".documentation-content > *:not(h1)",
            ); // Don't hide the title, it has its own animation
            elements.forEach((el) => {
                el.classList.add("animate-hidden"); // Hide initially ONLY if JS runs
                observer.observe(el);
            });
        }, 100);

        return () => {
            observer.disconnect();
        };
    }, [loading, readmeContent]);

    if (loading) {
        return (
            <div className="documentation-page-wrapper">
                <div className="documentation-container">
                    <div
                        className="documentation-content"
                        style={{
                            display: "flex",
                            justifyContent: "center",
                            alignItems: "center",
                            minHeight: "60vh",
                        }}
                    >
                        <p style={{fontSize: "1.25rem", color: "#64748b"}}>
                            Loading documentation...
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="documentation-page-wrapper">
            <div className="documentation-container">
                <div className="documentation-content">
                    <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        rehypePlugins={[rehypeRaw]}
                        components={{
                            img: ({node, ...props}) => {
                                const {height, width, style, ...rest} = props;
                                const imgStyle = {maxWidth: "100%", ...style};
                                if (height) {
                                    imgStyle.height = Number.isNaN(Number(height))
                                        ? height
                                        : `${height}px`;
                                    if (!width) imgStyle.width = "auto";
                                }
                                return (
                                    <img
                                        height={height}
                                        width={width}
                                        style={imgStyle}
                                        {...rest}
                                    />
                                );
                            },
                        }}
                    >
                        {readmeContent}
                    </ReactMarkdown>
                </div>
            </div>
        </div>
    );
};

export default Documentation;
