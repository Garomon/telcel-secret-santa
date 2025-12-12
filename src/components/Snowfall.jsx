import { useEffect, useState } from 'react';

const Snowfall = () => {
    const [snowflakes, setSnowflakes] = useState([]);

    useEffect(() => {
        const flakes = [];
        const snowSymbols = ['❄', '❅', '❆', '✦', '✧'];

        for (let i = 0; i < 50; i++) {
            flakes.push({
                id: i,
                left: Math.random() * 100,
                animationDuration: 5 + Math.random() * 10,
                animationDelay: Math.random() * 10,
                fontSize: 0.5 + Math.random() * 1,
                symbol: snowSymbols[Math.floor(Math.random() * snowSymbols.length)]
            });
        }
        setSnowflakes(flakes);
    }, []);

    return (
        <div className="snowfall">
            {snowflakes.map((flake) => (
                <span
                    key={flake.id}
                    className="snowflake"
                    style={{
                        left: `${flake.left}%`,
                        animationDuration: `${flake.animationDuration}s`,
                        animationDelay: `${flake.animationDelay}s`,
                        fontSize: `${flake.fontSize}rem`,
                    }}
                >
                    {flake.symbol}
                </span>
            ))}
        </div>
    );
};

export default Snowfall;
